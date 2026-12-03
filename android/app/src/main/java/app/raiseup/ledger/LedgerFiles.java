package app.raiseup.ledger;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.UriPermission;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import android.system.Os;
import com.lynx.jsbridge.LynxMethod;
import com.lynx.jsbridge.LynxModule;
import com.lynx.react.bridge.Callback;
import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONException;
import org.json.JSONObject;

public final class LedgerFiles extends LynxModule {
    static final String REFERENCE_NAME = "ledger-reference.jsonc";
    private static final String REFERENCE_DIRECTORY = "朕的钱";
    private static final String REFERENCE_URI = "referenceUri";
    private static final String REFERENCE_LOCATION = "referenceLocation";
    // A single queue also serializes writes across activity recreation.
    private static final ExecutorService IO = Executors.newSingleThreadExecutor();
    private final MainActivity activity;
    private final File ledger;

    public LedgerFiles(Context context, Object param) {
        super(context, param);
        activity = (MainActivity) param;
        ledger = new File(activity.getFilesDir(), "ledger.json");
    }

    @LynxMethod public void load(Callback callback) {
        IO.execute(() -> {
            try {
                String text = null;
                if (ledger.exists()) {
                    try (InputStream input = new FileInputStream(ledger)) {
                        text = readText(input);
                    }
                }
                success(callback, text);
            } catch (IOException e) {
                failure(callback, "无法读取设备上的账本。");
            }
        });
    }

    @LynxMethod public void save(String json, Callback callback) {
        IO.execute(() -> {
            File staging = new File(ledger.getParentFile(), "ledger.json.tmp");
            try {
                try (FileOutputStream output = new FileOutputStream(staging)) {
                    output.write(json.getBytes(StandardCharsets.UTF_8));
                    output.getFD().sync();
                }
                Os.rename(staging.getPath(), ledger.getPath());
                success(callback, null);
            } catch (Exception e) {
                staging.delete();
                failure(callback, "保存失败，请检查设备剩余空间。");
            }
        });
    }

    @LynxMethod public void open(Callback callback) { activity.pick(null, callback); }

    @LynxMethod public void exportFile(String json, Callback callback) { activity.pick(json, callback); }

    static String guideReferencePath(Context context) {
        String saved = guidePreferences(context).getString(REFERENCE_LOCATION, null);
        if (saved != null) return saved;
        if (Build.VERSION.SDK_INT < 29) return REFERENCE_NAME;
        return new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                REFERENCE_DIRECTORY + "/" + REFERENCE_NAME).getPath();
    }

    @LynxMethod public void copyGuidePrompt(String prefix, String suffix, Callback callback) {
        IO.execute(() -> {
            try {
                ContentResolver resolver = activity.getContentResolver();
                SharedPreferences preferences = guidePreferences(activity);
                byte[] reference;
                try (InputStream input = activity.getAssets().open(REFERENCE_NAME)) {
                    reference = readBytes(input);
                }
                String saved = preferences.getString(REFERENCE_URI, null);
                Uri uri = saved == null ? null : Uri.parse(saved);
                boolean downloads = Build.VERSION.SDK_INT >= 29;
                if (uri != null && matchesReference(resolver, uri, reference)) {
                    String location = downloads && MediaStore.AUTHORITY.equals(uri.getAuthority())
                            ? Downloads.location(resolver, uri) : documentLocation(uri);
                    copyPrompt(activity, prefix, suffix, location, callback);
                } else if (downloads) {
                    Uri created = Downloads.create(resolver, reference);
                    preferences.edit().putString(REFERENCE_URI, created.toString()).apply();
                    copyPrompt(activity, prefix, suffix, Downloads.location(resolver, created), callback);
                } else {
                    activity.pickGuideReference(callback, prefix, suffix, reference);
                }
            } catch (IOException | RuntimeException e) {
                guideFailure(activity, callback);
            }
        });
    }

    static void completeGuidePick(MainActivity activity, Intent data, String prefix, String suffix,
            byte[] reference, Callback callback) {
        IO.execute(() -> {
            ContentResolver resolver = activity.getContentResolver();
            Uri uri = data.getData();
            try {
                writeReference(resolver, uri, reference);
            } catch (IOException | RuntimeException e) {
                guideFailure(activity, callback);
                return;
            }
            SharedPreferences preferences = guidePreferences(activity);
            String saved = preferences.getString(REFERENCE_URI, null);
            try {
                int flags = Intent.FLAG_GRANT_READ_URI_PERMISSION
                        | (data.getFlags() & Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                try {
                    resolver.takePersistableUriPermission(uri, flags);
                } catch (SecurityException e) {
                    resolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION);
                }
                preferences.edit().putString(REFERENCE_URI, uri.toString()).apply();
                if (saved != null && !saved.equals(uri.toString())) {
                    for (UriPermission permission : resolver.getPersistedUriPermissions()) {
                        if (!permission.getUri().toString().equals(saved)) continue;
                        int previousFlags = (permission.isReadPermission() ? Intent.FLAG_GRANT_READ_URI_PERMISSION : 0)
                                | (permission.isWritePermission() ? Intent.FLAG_GRANT_WRITE_URI_PERMISSION : 0);
                        resolver.releasePersistableUriPermission(permission.getUri(), previousFlags);
                        break;
                    }
                }
            } catch (SecurityException ignored) {
                // Copy can still succeed with the temporary grant. A later click may reopen the picker.
            }
            copyPrompt(activity, prefix, suffix, documentLocation(uri), callback);
        });
    }

    private static SharedPreferences guidePreferences(Context context) {
        return context.getSharedPreferences("ledgerGuide", Context.MODE_PRIVATE);
    }

    private static boolean matchesReference(ContentResolver resolver, Uri uri, byte[] reference) {
        try (InputStream input = resolver.openInputStream(uri)) {
            if (input == null) return false;
            BufferedInputStream buffered = new BufferedInputStream(input);
            for (byte value : reference) {
                if (buffered.read() != (value & 0xff)) return false;
            }
            return buffered.read() == -1;
        } catch (IOException | RuntimeException e) {
            return false;
        }
    }

    private static void writeReference(ContentResolver resolver, Uri uri, byte[] reference) throws IOException {
        try (OutputStream output = resolver.openOutputStream(uri, "wt")) {
            if (output == null) throw new IOException();
            output.write(reference);
        }
        if (!matchesReference(resolver, uri, reference)) throw new IOException();
    }

    private static String documentLocation(Uri uri) {
        if ("com.android.externalstorage.documents".equals(uri.getAuthority())) {
            try {
                String id = DocumentsContract.getDocumentId(uri);
                if (id.startsWith("primary:")) {
                    return new File(Environment.getExternalStorageDirectory(), id.substring("primary:".length())).getPath();
                }
            } catch (IllegalArgumentException ignored) {
                // Use the original URI when the provider does not expose a document path.
            }
        }
        return uri.toString();
    }

    private static void copyPrompt(MainActivity activity, String prefix, String suffix, String location,
            Callback callback) {
        activity.runOnUiThread(() -> {
            if (activity.isFinishing() || activity.isDestroyed()) return;
            try {
                ClipboardManager clipboard = activity.getSystemService(ClipboardManager.class);
                clipboard.setPrimaryClip(ClipData.newPlainText("记账提示词", prefix + location + suffix));
            } catch (RuntimeException e) {
                failure(callback, "无法复制提示词，请重试。");
                return;
            }
            guidePreferences(activity).edit().putString(REFERENCE_LOCATION, location).apply();
            success(callback, location);
        });
    }

    private static void guideFailure(MainActivity activity, Callback callback) {
        activity.runOnUiThread(() -> {
            if (activity.isFinishing() || activity.isDestroyed()) return;
            failure(callback, "无法保存参考文件，请检查目标位置后重试。");
        });
    }

    private static final class Downloads {
        static Uri create(ContentResolver resolver, byte[] reference) throws IOException {
            ContentValues values = new ContentValues();
            values.put(MediaStore.Downloads.DISPLAY_NAME, REFERENCE_NAME);
            values.put(MediaStore.Downloads.MIME_TYPE, "application/octet-stream");
            values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/" + REFERENCE_DIRECTORY + "/");
            values.put(MediaStore.Downloads.IS_PENDING, 1);
            Uri uri = resolver.insert(MediaStore.Downloads.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY), values);
            if (uri == null) throw new IOException();
            try {
                writeReference(resolver, uri, reference);
                values.clear();
                values.put(MediaStore.Downloads.IS_PENDING, 0);
                if (resolver.update(uri, values, null, null) != 1) throw new IOException();
                return uri;
            } catch (IOException | RuntimeException e) {
                try {
                    resolver.delete(uri, null, null);
                } catch (RuntimeException ignored) {
                    // An unpublished row remains hidden and MediaStore expires it.
                }
                throw e;
            }
        }

        static String location(ContentResolver resolver, Uri uri) {
            String[] columns = {MediaStore.Downloads.RELATIVE_PATH, MediaStore.Downloads.DISPLAY_NAME};
            try (Cursor cursor = resolver.query(uri, columns, null, null, null)) {
                if (cursor != null && cursor.moveToFirst()) {
                    String relativePath = cursor.getString(0);
                    String name = cursor.getString(1);
                    if (relativePath != null && name != null) {
                        return new File(new File(Environment.getExternalStorageDirectory(), relativePath), name).getPath();
                    }
                }
            } catch (RuntimeException ignored) {
                // Keep the provider URI if its filesystem location cannot be resolved.
            }
            return uri.toString();
        }
    }

    static void completePick(ContentResolver resolver, Uri uri, String text, Callback callback) {
        IO.execute(() -> {
            try {
                if (text == null) {
                    String imported;
                    try (InputStream input = resolver.openInputStream(uri)) {
                        if (input == null) throw new IOException();
                        imported = readText(input);
                    }
                    success(callback, imported);
                } else {
                    try (OutputStream output = resolver.openOutputStream(uri, "wt")) {
                        if (output == null) throw new IOException();
                        output.write(text.getBytes(StandardCharsets.UTF_8));
                    }
                    success(callback, null);
                }
            } catch (Exception e) {
                failure(callback, text == null ? "无法读取所选文件，请选择 UTF-8 账本文件。" : "导出失败，请检查目标位置。");
            }
        });
    }

    static byte[] readBytes(InputStream input) throws IOException {
        ByteArrayOutputStream buffer = new ByteArrayOutputStream();
        byte[] part = new byte[8192];
        int count;
        while ((count = input.read(part)) != -1) buffer.write(part, 0, count);
        return buffer.toByteArray();
    }

    private static String readText(InputStream input) throws IOException {
        return StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(readBytes(input))).toString();
    }

    private static void success(Callback callback, String data) {
        try {
            callback.invoke(new JSONObject().put("ok", true).put("mode", "local").put("data", data).toString());
        } catch (JSONException invalidKey) {
            throw new AssertionError(invalidKey);
        }
    }

    static void failure(Callback callback, String reason) {
        callback.invoke("{\"ok\":false,\"error\":" + JSONObject.quote(reason) + "}");
    }
}
