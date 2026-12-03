package app.raiseup.ledger;

import android.app.Application;
import com.lynx.tasm.LynxEnv;

public final class LedgerApp extends Application {
    @Override public void onCreate() {
        super.onCreate();
        LynxEnv.inst().init(this, null, null, null);
    }
}
