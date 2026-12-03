package app.raiseup.ledger;

import android.app.Activity;
import android.content.Intent;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.Point;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.view.WindowInsets;
import android.view.RoundedCorner;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;
import android.widget.TextView;
import com.lynx.tasm.image.ImageContent;
import com.lynx.tasm.image.model.AnimationListener;
import com.lynx.tasm.image.model.ImageInfo;
import com.lynx.tasm.image.model.ImageLoadListener;
import com.lynx.tasm.image.model.ImageRequestInfo;
import com.lynx.tasm.image.model.LynxImageFetcher;
import com.lynx.react.bridge.Callback;
import com.lynx.react.bridge.JavaOnlyArray;
import com.lynx.tasm.LynxView;
import com.lynx.tasm.LynxViewBuilder;
import com.lynx.tasm.behavior.Behavior;
import com.lynx.tasm.behavior.BuiltInUIRegistry;
import com.lynx.tasm.behavior.LynxContext;
import com.lynx.tasm.behavior.shadow.ShadowNode;
import com.lynx.tasm.behavior.ui.LynxUI;
import com.lynx.xelement.input.LynxUIInput;
import com.lynx.xelement.input.LynxUIInputShadowNode;
import com.lynx.xelement.input.LynxUITextArea;
import com.lynx.xelement.input.LynxUITextAreaShadowNode;
import java.io.InputStream;
import java.io.IOException;
import java.util.HashMap;
import java.util.Map;

public final class MainActivity extends Activity {
    private static final int PICK_LEDGER = 100;
    private static final String GUIDE_IMAGE = "asset:///touch-icon.png";
    private LynxView page;
    private Callback pickerCallback;
    private PickResult pickerResult;
    private float lastSafeLeft = Float.NaN;
    private float lastSafeRight = Float.NaN;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private int backMode;
    private int backToken;
    private int pendingBack;
    private Object backCallback;
    private interface PickResult {
        void complete(Intent data);
    }
    private final Runnable backTimeout = () -> {
        pendingBack = 0;
        updateBackMode(0);
    };

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(Color.rgb(246, 248, 245));
        getWindow().setNavigationBarColor(Build.VERSION.SDK_INT >= 26 ? Color.WHITE : Color.BLACK);
        int systemUi = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
        if (Build.VERSION.SDK_INT >= 26) systemUi |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        getWindow().getDecorView().setSystemUiVisibility(systemUi);
        LynxViewBuilder builder = new LynxViewBuilder();
        builder.addBehavior(BuiltInUIRegistry.getInstance().getBuiltInUIBehaviors().get("image"));
        builder.setImageFetcher(new LynxImageFetcher() {
            @Override public void loadImage(ImageRequestInfo request, ImageLoadListener listener,
                    AnimationListener animation, Context context) {
                listener.onRequestSubmit(request);
                Bitmap image;
                try {
                    if (!GUIDE_IMAGE.equals(request.getUrl())) throw new IOException("Unknown image URL");
                    try (InputStream input = context.getAssets().open("touch-icon.png")) {
                        image = BitmapFactory.decodeStream(input);
                    }
                    if (image == null) throw new IOException("Unable to decode touch-icon.png");
                } catch (IOException e) {
                    listener.onFailure(30199, e);
                    return;
                }
                listener.onSuccess(new ImageContent(image), request,
                        new ImageInfo(image.getWidth(), image.getHeight(), false));
            }

            @Override public void releaseImage(ImageRequestInfo request) {}
        });
        builder.registerModule("LedgerFiles", LedgerFiles.class, this);
        builder.registerModule("LedgerNavigation", LedgerNavigation.class, this);
        builder.addBehavior(new Behavior("input") {
            @Override public LynxUI createUI(LynxContext ctx) { return new LynxUIInput(ctx); }
            @Override public ShadowNode createShadowNode() { return new LynxUIInputShadowNode(); }
        });
        builder.addBehavior(new Behavior("textarea") {
            @Override public LynxUI createUI(LynxContext ctx) { return new LynxUITextArea(ctx); }
            @Override public ShadowNode createShadowNode() { return new LynxUITextAreaShadowNode(); }
        });
        try (InputStream source = getAssets().open("main.lynx.bundle")) {
            page = builder.build(this);
            setContentView(page);
            publishHostSafeArea(0, 0);
            page.addOnLayoutChangeListener((view, left, top, right, bottom,
                    oldLeft, oldTop, oldRight, oldBottom) -> updateHostSafeArea());
            page.renderTemplateWithBaseUrl(LedgerFiles.readBytes(source), "{}", "asset:///main.lynx.bundle");
        } catch (IOException error) {
            TextView message = new TextView(this);
            message.setText("无法读取应用内的账本页面。请重新安装应用。");
            setContentView(message);
        }
    }

    void updateBack(int token, int mode) {
        runOnUiThread(() -> {
            if (isDestroyed() || isFinishing()) return;
            if (token != 0) {
                if (token != pendingBack) return;
                pendingBack = 0;
                mainHandler.removeCallbacks(backTimeout);
            }
            updateBackMode(mode);
        });
    }

    private void updateBackMode(int mode) {
        backMode = mode;
        if (Build.VERSION.SDK_INT >= 33) {
            if (mode != 0 && backCallback == null) backCallback = Android33.register(this);
            if (mode == 0 && backCallback != null) {
                Android33.unregister(this, backCallback);
                backCallback = null;
            }
        }
    }

    private void dispatchBack() {
        if (pendingBack != 0 || page == null) return;
        pendingBack = ++backToken;
        mainHandler.postDelayed(backTimeout, 1000);
        page.sendGlobalEvent("ledger-back", JavaOnlyArray.of(pendingBack, false));
    }

    @Override public void onBackPressed() {
        if (backMode == 0) super.onBackPressed();
        else dispatchBack();
    }

    private static final class Android33 {
        static OnBackInvokedCallback register(MainActivity activity) {
            OnBackInvokedCallback callback = activity::dispatchBack;
            // The default priority lets the IME consume Back before application content.
            activity.getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT, callback);
            return callback;
        }

        static void unregister(MainActivity activity, Object callback) {
            activity.getOnBackInvokedDispatcher().unregisterOnBackInvokedCallback((OnBackInvokedCallback) callback);
        }
    }

    private void publishHostSafeArea(float left, float right) {
        if (Float.compare(lastSafeLeft, left) == 0 && Float.compare(lastSafeRight, right) == 0) return;
        lastSafeLeft = left;
        lastSafeRight = right;
        Map<String, Object> safeArea = new HashMap<>();
        safeArea.put("left", left);
        safeArea.put("right", right);
        safeArea.put("bottom", 0f);
        Map<String, Object> props = new HashMap<>();
        props.put("hostSafeArea", safeArea);
        props.put("guideReferencePath", LedgerFiles.guideReferencePath(this));
        props.put("guideBrandImage", GUIDE_IMAGE);
        page.updateGlobalProps(props);
    }

    private void updateHostSafeArea() {
        if (page == null || page.getWidth() == 0 || page.getHeight() == 0) return;
        float left = 0, right = 0;
        if (Build.VERSION.SDK_INT >= 31) {
            WindowInsets insets = page.getRootWindowInsets();
            if (insets != null) {
                int[] location = new int[2];
                page.getLocationInWindow(location);
                int pageLeft = location[0], pageTop = location[1];
                int pageRight = pageLeft + page.getWidth();
                int pageBottom = pageTop + page.getHeight();
                for (int position : new int[]{
                        RoundedCorner.POSITION_BOTTOM_LEFT, RoundedCorner.POSITION_BOTTOM_RIGHT}) {
                    RoundedCorner corner = insets.getRoundedCorner(position);
                    if (corner == null || corner.getRadius() == 0) continue;
                    Point center = corner.getCenter();
                    float dy = pageBottom - center.y;
                    float radius = corner.getRadius();
                    // The lower quarter circle only intrudes below its center.
                    if (dy <= 0 || dy > radius) continue;
                    float dx = (float) Math.sqrt(radius * radius - dy * dy);
                    if (position == RoundedCorner.POSITION_BOTTOM_LEFT) {
                        left = Math.max(left, Math.max(0, center.x - dx - pageLeft));
                    } else {
                        right = Math.max(right, Math.max(0, pageRight - center.x - dx));
                    }
                }
            }
        }
        float density = getResources().getDisplayMetrics().density;
        publishHostSafeArea((float) Math.ceil(left / density), (float) Math.ceil(right / density));
    }

    void pick(String text, Callback callback) {
        boolean exporting = text != null;
        pick(exporting ? "ledger.json" : null, exporting ? "application/json" : "*/*", callback,
                data -> LedgerFiles.completePick(getContentResolver(), data.getData(), text, callback));
    }

    void pickGuideReference(Callback callback, String prefix, String suffix, byte[] reference) {
        pick(LedgerFiles.REFERENCE_NAME, "application/octet-stream", callback,
                data -> LedgerFiles.completeGuidePick(this, data, prefix, suffix, reference, callback));
    }

    private void pick(String saveName, String mimeType, Callback callback, PickResult completion) {
        runOnUiThread(() -> {
            if (pickerCallback != null || isFinishing() || isDestroyed()) {
                LedgerFiles.failure(callback, "当前无法打开文件选择器。");
                return;
            }
            boolean exporting = saveName != null;
            Intent intent = new Intent(exporting ? Intent.ACTION_CREATE_DOCUMENT : Intent.ACTION_OPEN_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType(mimeType);
            if (exporting) intent.putExtra(Intent.EXTRA_TITLE, saveName);
            pickerCallback = callback;
            pickerResult = completion;
            try {
                startActivityForResult(intent, PICK_LEDGER);
            } catch (RuntimeException e) {
                pickerCallback = null;
                pickerResult = null;
                LedgerFiles.failure(callback, "设备无法打开文件选择器。");
            }
        });
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != PICK_LEDGER || pickerCallback == null) return;
        Callback callback = pickerCallback;
        PickResult completion = pickerResult;
        pickerCallback = null;
        pickerResult = null;
        if (result == RESULT_CANCELED) {
            callback.invoke("{\"ok\":false,\"cancelled\":true}");
        } else if (result != RESULT_OK || data == null || data.getData() == null) {
            LedgerFiles.failure(callback, "未能取得所选文件。");
        } else {
            completion.complete(data);
        }
    }

    @Override protected void onResume() {
        super.onResume();
        if (page != null) page.onEnterForeground();
    }

    @Override protected void onPause() {
        if (page != null) page.onEnterBackground();
        super.onPause();
    }

    @Override protected void onDestroy() {
        mainHandler.removeCallbacks(backTimeout);
        updateBackMode(0);
        if (page != null) page.destroy();
        pickerCallback = null;
        pickerResult = null;
        super.onDestroy();
    }
}
