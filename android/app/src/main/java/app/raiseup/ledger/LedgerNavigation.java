package app.raiseup.ledger;

import android.content.Context;
import com.lynx.jsbridge.LynxMethod;
import com.lynx.jsbridge.LynxModule;

public final class LedgerNavigation extends LynxModule {
    private final MainActivity activity;

    public LedgerNavigation(Context context, Object param) {
        super(context, param);
        activity = (MainActivity) param;
    }

    @LynxMethod public void update(int mode) {
        activity.updateBack(0, mode);
    }

    @LynxMethod public void complete(int token, int mode) {
        activity.updateBack(token, mode);
    }
}
