package app.taktikin.vtuber;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.Outline;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.util.Base64;
import android.util.DisplayMetrics;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewConfiguration;
import android.view.ViewOutlineProvider;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.core.content.ContextCompat;
import java.lang.ref.WeakReference;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

public class FloatingPipOverlayService extends Service {
    public static final String ACTION_START = "app.taktikin.vtuber.action.START_FLOATING_PIP";
    public static final String ACTION_UPDATE = "app.taktikin.vtuber.action.UPDATE_FLOATING_PIP";
    public static final String ACTION_STOP = "app.taktikin.vtuber.action.STOP_FLOATING_PIP";
    public static final String EXTRA_SHAPE = "pip_shape";
    public static final String EXTRA_SIZE_DP = "pip_size_dp";

    private static final String CHANNEL_ID = "taktikin_floating_pip_channel";
    private static final int NOTIF_ID = 4108;
    private static final String PREFS_NAME = "taktikin_pip_prefs";
    private static final String KEY_POS_X = "overlay_pos_x";
    private static final String KEY_POS_Y = "overlay_pos_y";

    public interface OverlayStateListener {
        void onOverlayClosed();
    }

    private static final AtomicBoolean running = new AtomicBoolean(false);
    private static volatile WeakReference<FloatingPipOverlayService> activeInstance =
        new WeakReference<>(null);
    private static volatile OverlayStateListener stateListener;
    private static volatile Bitmap lastPendingBitmap;

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final ExecutorService decodeExecutor = Executors.newSingleThreadExecutor();
    private final AtomicBoolean isDecoding = new AtomicBoolean(false);

    private WindowManager windowManager;
    private WindowManager.LayoutParams layoutParams;
    private FrameLayout rootView;
    private ImageView avatarImageView;
    private View borderView;
    private LinearLayout controlsOverlay;

    private String pipShape = "normal";
    private int pipSizeDp = 120;
    private int pipWidthPx = 120;
    private int pipHeightPx = 160;
    private long lastTapAt = 0L;

    private final Runnable hideControlsRunnable = () -> {
        if (controlsOverlay != null) {
            controlsOverlay.setVisibility(View.GONE);
        }
    };

    public static void setStateListener(OverlayStateListener listener) {
        stateListener = listener;
    }

    public static boolean isRunning() {
        return running.get();
    }

    public static void pushBase64Frame(String base64Payload) {
        if (!running.get() || base64Payload == null || base64Payload.isEmpty()) {
            return;
        }
        FloatingPipOverlayService svc = activeInstance.get();
        if (svc == null) {
            return;
        }
        svc.decodeAndDisplayFrame(base64Payload);
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        running.set(true);
        activeInstance = new WeakReference<>(this);
        windowManager = (WindowManager) getSystemService(Context.WINDOW_SERVICE);
        createNotificationChannel();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : ACTION_START;
        if (ACTION_STOP.equals(action)) {
            stopSelf();
            return START_NOT_STICKY;
        }

        if (intent != null) {
            String nextShape = intent.getStringExtra(EXTRA_SHAPE);
            if (nextShape != null) {
                pipShape = normalizeShape(nextShape);
            }
            if (intent.hasExtra(EXTRA_SIZE_DP)) {
                pipSizeDp = clampSizeDp(intent.getIntExtra(EXTRA_SIZE_DP, pipSizeDp));
            }
        }

        startForegroundSafely();
        ensureOverlayView();
        applyShapeAndSize();

        if (lastPendingBitmap != null && avatarImageView != null) {
            avatarImageView.setImageBitmap(lastPendingBitmap);
        }

        return START_NOT_STICKY;
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        if (rootView != null && layoutParams != null && windowManager != null) {
            clampWindowPosition();
            try {
                windowManager.updateViewLayout(rootView, layoutParams);
            } catch (Exception ignored) {
                // ignore if view already detached
            }
        }
    }

    @Override
    public void onDestroy() {
        running.set(false);
        activeInstance.clear();
        mainHandler.removeCallbacks(hideControlsRunnable);

        if (rootView != null && windowManager != null) {
            try {
                windowManager.removeView(rootView);
            } catch (Exception ignored) {
                // ignore
            }
            rootView = null;
        }

        try {
            decodeExecutor.shutdownNow();
        } catch (Exception ignored) {
            // ignore
        }

        OverlayStateListener listener = stateListener;
        if (listener != null) {
            mainHandler.post(listener::onOverlayClosed);
        }

        super.onDestroy();
    }

    private String normalizeShape(String raw) {
        if ("circle".equals(raw) || "square".equals(raw)) {
            return raw;
        }
        return "normal";
    }

    private int clampSizeDp(int size) {
        return Math.max(56, Math.min(240, size));
    }

    private int dpToPx(int dp) {
        return Math.round(
            TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP,
                dp,
                getResources().getDisplayMetrics()
            )
        );
    }

    private int[] getScreenBounds() {
        if (windowManager != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            try {
                Rect bounds = windowManager.getCurrentWindowMetrics().getBounds();
                if (bounds.width() > 0 && bounds.height() > 0) {
                    return new int[] { bounds.width(), bounds.height() };
                }
            } catch (Exception ignored) {
                // fall back to DisplayMetrics
            }
        }
        DisplayMetrics dm = getResources().getDisplayMetrics();
        return new int[] { Math.max(320, dm.widthPixels), Math.max(480, dm.heightPixels) };
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return;
        }
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) {
            return;
        }
        NotificationChannel channel = new NotificationChannel(
            CHANNEL_ID,
            "PiP Mengambang Taktikin",
            NotificationManager.IMPORTANCE_LOW
        );
        channel.setDescription("Menampilkan avatar VTuber melayang bebas di atas aplikasi lain.");
        channel.setShowBadge(false);
        nm.createNotificationChannel(channel);
    }

    private void startForegroundSafely() {
        Intent returnIntent = new Intent(this, MainActivity.class);
        returnIntent.addFlags(
            Intent.FLAG_ACTIVITY_NEW_TASK |
            Intent.FLAG_ACTIVITY_SINGLE_TOP |
            Intent.FLAG_ACTIVITY_REORDER_TO_FRONT
        );
        int pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            pendingFlags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent contentIntent = PendingIntent.getActivity(this, 0, returnIntent, pendingFlags);

        Intent stopIntent = new Intent(this, FloatingPipOverlayService.class);
        stopIntent.setAction(ACTION_STOP);
        PendingIntent stopPending = PendingIntent.getService(this, 1, stopIntent, pendingFlags);

        Notification.Builder builder =
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, CHANNEL_ID)
                : new Notification.Builder(this);

        Notification notification = builder
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle("Taktikin PiP Aktif")
            .setContentText("Seret avatar ke mana saja. Ketuk untuk kembali ke studio.")
            .setContentIntent(contentIntent)
            .addAction(
                new Notification.Action.Builder(null, "Tutup PiP", stopPending).build()
            )
            .setOngoing(true)
            .build();

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            int fgsType = ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK;
            boolean hasCamera =
                ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) ==
                PackageManager.PERMISSION_GRANTED;
            boolean hasMic =
                ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) ==
                PackageManager.PERMISSION_GRANTED;
            if (hasCamera) {
                fgsType |= ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA;
            }
            if (hasMic) {
                fgsType |= ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE;
            }
            try {
                startForeground(NOTIF_ID, notification, fgsType);
            } catch (SecurityException ex) {
                startForeground(
                    NOTIF_ID,
                    notification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
                );
            }
        } else {
            startForeground(NOTIF_ID, notification);
        }
    }

    private void ensureOverlayView() {
        if (rootView != null || windowManager == null) {
            return;
        }

        rootView = new FrameLayout(this);
        rootView.setBackgroundColor(Color.parseColor("#0F1115"));
        rootView.setElevation(dpToPx(8));
        rootView.setClipToOutline(true);

        avatarImageView = new ImageView(this);
        avatarImageView.setScaleType(ImageView.ScaleType.CENTER_CROP);
        rootView.addView(
            avatarImageView,
            new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        );

        borderView = new View(this);
        borderView.setClickable(false);
        borderView.setFocusable(false);
        rootView.addView(
            borderView,
            new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        );

        controlsOverlay = buildControlsOverlay();
        controlsOverlay.setVisibility(View.GONE);
        FrameLayout.LayoutParams ctrlParams = new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.WRAP_CONTENT,
            FrameLayout.LayoutParams.WRAP_CONTENT
        );
        ctrlParams.gravity = Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL;
        ctrlParams.bottomMargin = dpToPx(6);
        rootView.addView(controlsOverlay, ctrlParams);

        int windowType =
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                : WindowManager.LayoutParams.TYPE_PHONE;

        layoutParams = new WindowManager.LayoutParams(
            pipWidthPx,
            pipHeightPx,
            windowType,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE |
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN |
                WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED,
            PixelFormat.TRANSLUCENT
        );
        layoutParams.gravity = Gravity.TOP | Gravity.START;

        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        int[] screen = getScreenBounds();
        int defaultX = Math.max(dpToPx(12), screen[0] - dpToPx(pipSizeDp) - dpToPx(18));
        int defaultY = Math.max(dpToPx(80), screen[1] - dpToPx(pipSizeDp) - dpToPx(140));
        layoutParams.x = prefs.getInt(KEY_POS_X, defaultX);
        layoutParams.y = prefs.getInt(KEY_POS_Y, defaultY);

        attachDragAndTapListener();
        windowManager.addView(rootView, layoutParams);
    }

    private LinearLayout buildControlsOverlay() {
        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER);
        int padH = dpToPx(5);
        int padV = dpToPx(3);
        bar.setPadding(padH, padV, padH, padV);

        GradientDrawable pillBg = new GradientDrawable();
        pillBg.setColor(Color.parseColor("#CC11141B"));
        pillBg.setCornerRadius(dpToPx(999));
        pillBg.setStroke(dpToPx(1), Color.parseColor("#44FFFFFF"));
        bar.setBackground(pillBg);

        TextView btnReturn = createMiniActionButton("↗", Color.parseColor("#FFFFFFFF"));
        btnReturn.setContentDescription("Kembali ke Taktikin");
        btnReturn.setOnClickListener(v -> returnToStudioApp());

        View spacer = new View(this);
        LinearLayout.LayoutParams spParams = new LinearLayout.LayoutParams(dpToPx(6), 1);

        TextView btnClose = createMiniActionButton("✕", Color.parseColor("#FFFF7A90"));
        btnClose.setContentDescription("Tutup PiP");
        btnClose.setOnClickListener(v -> stopSelf());

        bar.addView(btnReturn);
        bar.addView(spacer, spParams);
        bar.addView(btnClose);
        return bar;
    }

    private TextView createMiniActionButton(String symbol, int textColor) {
        TextView tv = new TextView(this);
        tv.setText(symbol);
        tv.setTextColor(textColor);
        tv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        tv.setTypeface(Typeface.DEFAULT_BOLD);
        tv.setGravity(Gravity.CENTER);
        int size = dpToPx(22);
        tv.setLayoutParams(new LinearLayout.LayoutParams(size, size));
        return tv;
    }

    private void attachDragAndTapListener() {
        final int touchSlop = ViewConfiguration.get(this).getScaledTouchSlop();
        rootView.setOnTouchListener(
            new View.OnTouchListener() {
                private int startX;
                private int startY;
                private float downRawX;
                private float downRawY;
                private boolean dragging;

                @Override
                public boolean onTouch(View v, MotionEvent event) {
                    if (layoutParams == null || windowManager == null) {
                        return false;
                    }
                    switch (event.getActionMasked()) {
                        case MotionEvent.ACTION_DOWN:
                            startX = layoutParams.x;
                            startY = layoutParams.y;
                            downRawX = event.getRawX();
                            downRawY = event.getRawY();
                            dragging = false;
                            v.setScaleX(0.97f);
                            v.setScaleY(0.97f);
                            return true;

                        case MotionEvent.ACTION_MOVE:
                            float dx = event.getRawX() - downRawX;
                            float dy = event.getRawY() - downRawY;
                            if (!dragging && Math.hypot(dx, dy) > touchSlop) {
                                dragging = true;
                                if (controlsOverlay != null) {
                                    controlsOverlay.setVisibility(View.GONE);
                                }
                                mainHandler.removeCallbacks(hideControlsRunnable);
                            }
                            if (dragging) {
                                layoutParams.x = Math.round(startX + dx);
                                layoutParams.y = Math.round(startY + dy);
                                clampWindowPosition();
                                try {
                                    windowManager.updateViewLayout(rootView, layoutParams);
                                } catch (Exception ignored) {
                                    // ignore
                                }
                            }
                            return true;

                        case MotionEvent.ACTION_UP:
                        case MotionEvent.ACTION_CANCEL:
                            v.setScaleX(1f);
                            v.setScaleY(1f);
                            if (dragging) {
                                saveWindowPosition();
                            } else {
                                handleOverlayTap();
                            }
                            return true;
                    }
                    return false;
                }
            }
        );
    }

    private void handleOverlayTap() {
        long now = System.currentTimeMillis();
        if (now - lastTapAt <= 320L) {
            lastTapAt = 0L;
            returnToStudioApp();
            return;
        }
        lastTapAt = now;

        if (controlsOverlay == null) {
            return;
        }
        if (controlsOverlay.getVisibility() == View.VISIBLE) {
            controlsOverlay.setVisibility(View.GONE);
            mainHandler.removeCallbacks(hideControlsRunnable);
        } else {
            controlsOverlay.setVisibility(View.VISIBLE);
            mainHandler.removeCallbacks(hideControlsRunnable);
            mainHandler.postDelayed(hideControlsRunnable, 3200L);
        }
    }

    private void returnToStudioApp() {
        Intent intent = new Intent(this, MainActivity.class);
        intent.addFlags(
            Intent.FLAG_ACTIVITY_NEW_TASK |
            Intent.FLAG_ACTIVITY_SINGLE_TOP |
            Intent.FLAG_ACTIVITY_REORDER_TO_FRONT
        );
        startActivity(intent);
        stopSelf();
    }

    private void applyShapeAndSize() {
        if (rootView == null || layoutParams == null || windowManager == null) {
            return;
        }

        int heightDp = pipSizeDp;
        int widthDp =
            ("circle".equals(pipShape) || "square".equals(pipShape))
                ? heightDp
                : Math.max(42, Math.round(heightDp * 0.75f));

        pipWidthPx = dpToPx(widthDp);
        pipHeightPx = dpToPx(heightDp);

        layoutParams.width = pipWidthPx;
        layoutParams.height = pipHeightPx;
        clampWindowPosition();

        final float cornerPx =
            "circle".equals(pipShape)
                ? pipWidthPx * 0.5f
                : "square".equals(pipShape)
                    ? dpToPx(Math.max(8, Math.round(heightDp * 0.12f)))
                    : dpToPx(Math.max(8, Math.round(heightDp * 0.08f)));

        rootView.setOutlineProvider(
            new ViewOutlineProvider() {
                @Override
                public void getOutline(View view, Outline outline) {
                    if ("circle".equals(pipShape)) {
                        outline.setOval(0, 0, view.getWidth(), view.getHeight());
                    } else {
                        outline.setRoundRect(0, 0, view.getWidth(), view.getHeight(), cornerPx);
                    }
                }
            }
        );
        rootView.setClipToOutline(true);
        rootView.invalidateOutline();

        if (borderView != null) {
            GradientDrawable border = new GradientDrawable();
            border.setColor(Color.TRANSPARENT);
            border.setStroke(dpToPx(2), Color.parseColor("#55FFFFFF"));
            if ("circle".equals(pipShape)) {
                border.setShape(GradientDrawable.OVAL);
            } else {
                border.setShape(GradientDrawable.RECTANGLE);
                border.setCornerRadius(cornerPx);
            }
            borderView.setBackground(border);
        }

        if (avatarImageView != null) {
            avatarImageView.setScaleType(
                "circle".equals(pipShape) || "square".equals(pipShape)
                    ? ImageView.ScaleType.CENTER_CROP
                    : ImageView.ScaleType.FIT_CENTER
            );
        }

        if (controlsOverlay != null && controlsOverlay.getLayoutParams() instanceof FrameLayout.LayoutParams) {
            FrameLayout.LayoutParams lp = (FrameLayout.LayoutParams) controlsOverlay.getLayoutParams();
            lp.gravity =
                heightDp < 84
                    ? Gravity.CENTER
                    : (Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL);
            lp.bottomMargin = heightDp < 84 ? 0 : dpToPx(6);
            controlsOverlay.setLayoutParams(lp);
        }

        try {
            windowManager.updateViewLayout(rootView, layoutParams);
        } catch (Exception ignored) {
            // ignore
        }
    }

    private void clampWindowPosition() {
        if (layoutParams == null) {
            return;
        }
        int[] screen = getScreenBounds();
        int maxX = Math.max(0, screen[0] - pipWidthPx);
        int maxY = Math.max(0, screen[1] - pipHeightPx);
        layoutParams.x = Math.max(0, Math.min(maxX, layoutParams.x));
        layoutParams.y = Math.max(0, Math.min(maxY, layoutParams.y));
    }

    private void saveWindowPosition() {
        if (layoutParams == null) {
            return;
        }
        try {
            getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .putInt(KEY_POS_X, layoutParams.x)
                .putInt(KEY_POS_Y, layoutParams.y)
                .apply();
        } catch (Exception ignored) {
            // ignore
        }
    }

    private void decodeAndDisplayFrame(String rawBase64) {
        if (!isDecoding.compareAndSet(false, true)) {
            return;
        }
        decodeExecutor.execute(() -> {
            try {
                String clean = rawBase64;
                int commaIdx = clean.indexOf(',');
                if (commaIdx >= 0) {
                    clean = clean.substring(commaIdx + 1);
                }
                byte[] bytes = Base64.decode(clean, Base64.DEFAULT);
                Bitmap bmp = BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
                if (bmp != null) {
                    lastPendingBitmap = bmp;
                    mainHandler.post(() -> {
                        if (running.get() && avatarImageView != null) {
                            avatarImageView.setImageBitmap(bmp);
                        }
                    });
                }
            } catch (Exception ignored) {
                // ignore malformed frames
            } finally {
                isDecoding.set(false);
            }
        });
    }
}
