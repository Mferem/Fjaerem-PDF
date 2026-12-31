package no.fjaerem.pdf;

import android.app.Activity;
import android.content.ClipData;
import android.content.ContentValues;
import android.content.Intent;
import android.database.Cursor;
import android.graphics.Insets;
import android.net.Uri;
import android.os.*;
import android.print.*;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.view.WindowInsets;
import android.webkit.*;
import android.widget.FrameLayout;
import java.io.*;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.*;
import org.json.JSONObject;

/** Skall rundt nettappen: tar imot PDF-er fra andre apper, og lagrer, henter bilder og skriver ut med Android sine egne dialoger. */
public class MainActivity extends Activity {
  static final String VERT = "appassets.androidplatform.net", START = "https://" + VERT + "/index.html";
  static final String REPO = "Mferem/Fjaerem-PDF";
  static final int VELG = 1, LAGRE = 2;
  WebView web;
  final Map<String, File> inn = new HashMap<>();
  final ArrayDeque<String> ko = new ArrayDeque<>();
  int nr = 0;
  ValueCallback<Uri[]> velger;
  Uri foto;
  File ut;
  OutputStream utStrom;

  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    FrameLayout rot = new FrameLayout(this);
    rot.setBackgroundColor(getColor(R.color.petrol));
    setContentView(rot);
    rot.setOnApplyWindowInsetsListener((v, w) -> {
      if (Build.VERSION.SDK_INT >= 30) { Insets i = w.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime()); v.setPadding(i.left, i.top, i.right, i.bottom); return WindowInsets.CONSUMED; }
      v.setPadding(w.getSystemWindowInsetLeft(), w.getSystemWindowInsetTop(), w.getSystemWindowInsetRight(), w.getSystemWindowInsetBottom()); return w.consumeSystemWindowInsets();
    });
    WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
    lagWeb(rot);
    if (b == null) { slett(new File(getCacheDir(), "inn")); slett(new File(getCacheDir(), "ut")); taImot(getIntent()); if (BuildConfig.OPPDATERING) seEtterNy(); }
  }

  void lagWeb(FrameLayout rot) {
    web = new WebView(this);
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setAllowFileAccess(false); s.setAllowContentAccess(false);
    s.setSupportZoom(false); s.setTextZoom(100); s.setBlockNetworkLoads(true);
    web.setBackgroundColor(getColor(R.color.petrol));
    web.addJavascriptInterface(new Bro(), "FjAndroid");
    web.setWebViewClient(new WebViewClient() {
      @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
        Uri u = r.getUrl();
        if (!"https".equals(u.getScheme())) return null;
        try {
          if (VERT.equals(u.getHost())) {
            String p = u.getPath() == null ? "" : u.getPath().substring(1);
            if (p.startsWith("_inn/")) { File f; synchronized (inn) { f = inn.remove(p.substring(5)); } if (f != null) return svar("application/pdf", new FileInputStream(f)); }
            else if (p.matches("index\\.html|ocr\\.js|lisenser\\.txt")) return svar(p.endsWith("html") ? "text/html" : p.endsWith("js") ? "text/javascript" : "text/plain", getAssets().open("www/" + p));
          }
        } catch (IOException e) { /* 404 under */ }
        return new WebResourceResponse("text/plain", "utf-8", 404, "Finnes ikke", null, new ByteArrayInputStream(new byte[0]));
      }
      @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
        if (VERT.equals(r.getUrl().getHost())) return false;
        if ("https".equals(r.getUrl().getScheme())) aapne(r.getUrl());
        return true;
      }
      @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { rot.removeView(v); v.destroy(); lagWeb(rot); return true; }
    });
    web.setWebChromeClient(new WebChromeClient() {
      @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> svar, FileChooserParams p) {
        if (velger != null) velger.onReceiveValue(null);
        velger = svar; foto = null;
        String akt = String.join(",", p.getAcceptTypes());
        boolean bilde = akt.contains("image");
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(bilde ? "image/*" : akt.contains("pdf") ? "application/pdf" : "*/*");
        i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
        try {
          if (bilde) {
            i = Intent.createChooser(new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("image/*"), "Velg bilde");
            if (Build.VERSION.SDK_INT >= 29) try {
              ContentValues c = new ContentValues(); c.put(MediaStore.Images.Media.DISPLAY_NAME, "Fjaerem-" + System.currentTimeMillis() + ".jpg"); c.put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
              foto = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, c);
              Intent k = new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, foto).addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
              k.setClipData(ClipData.newRawUri("", foto));
              i.putExtra(Intent.EXTRA_INITIAL_INTENTS, new Intent[] { k });
            } catch (RuntimeException e) { foto = null; }
          }
          startActivityForResult(i, VELG); return true;
        } catch (RuntimeException e) { velger = null; return false; }
      }
    });
    rot.addView(web, new FrameLayout.LayoutParams(-1, -1));
    web.loadUrl(START);
  }

  static WebResourceResponse svar(String type, InputStream s) { return new WebResourceResponse(type, "utf-8", 200, "OK", Collections.singletonMap("Cache-Control", "no-store"), s); }
  void js(String k) { runOnUiThread(() -> { if (web != null) web.evaluateJavascript(k, null); }); }
  void ferdig(boolean ok) { js("window.__fjFerdig&&__fjFerdig(" + ok + ")"); }
  void aapne(Uri u) { try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (RuntimeException e) { js("window.__fjMelding&&__fjMelding('Fant ingen app som kan åpne lenken.')"); } }
  static void slett(File d) { File[] l = d.listFiles(); if (l != null) for (File f : l) f.delete(); }
  static void kopier(InputStream a, OutputStream b) throws IOException { byte[] t = new byte[65536]; for (int n; (n = a.read(t)) > 0; ) b.write(t, 0, n); }

  @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); setIntent(i); taImot(i); }

  /** PDF-en kopieres med en gang, fordi tilgangen til den kan forsvinne. */
  @SuppressWarnings("deprecation") void taImot(Intent i) {
    if (i == null || i.getAction() == null) return;
    Uri u = Intent.ACTION_SEND.equals(i.getAction()) ? (Uri) i.getParcelableExtra(Intent.EXTRA_STREAM) : Intent.ACTION_MAIN.equals(i.getAction()) ? null : i.getData();
    if (u == null) return;
    String id = String.valueOf(++nr);
    new Thread(() -> {
      try {
        String navn = u.getLastPathSegment();
        if ("content".equals(u.getScheme())) try (Cursor c = getContentResolver().query(u, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) { if (c != null && c.moveToFirst() && c.getString(0) != null) navn = c.getString(0); } catch (RuntimeException e) { /* navnet er ikke nødvendig */ }
        File d = new File(getCacheDir(), "inn"), f = new File(d, id); d.mkdirs();
        try (InputStream a = getContentResolver().openInputStream(u); OutputStream b = new FileOutputStream(f)) { kopier(a, b); }
        if (navn == null) navn = "Dokument.pdf"; if (!navn.toLowerCase(Locale.ROOT).endsWith(".pdf")) navn += ".pdf";
        synchronized (inn) { inn.put(id, f); ko.add(new JSONObject().put("id", id).put("navn", navn).toString()); }
        js("window.__fjInn&&__fjInn()");
      } catch (Exception e) { android.util.Log.e("FjaeremPDF", "Lesing feilet", e); js("window.__fjMelding&&__fjMelding('Klarte ikke å lese filen fra den andre appen.')"); }
    }).start();
  }

  void seEtterNy() {
    new Thread(() -> {
      try {
        HttpURLConnection c = (HttpURLConnection) new URL("https://api.github.com/repos/" + REPO + "/releases/latest").openConnection();
        c.setConnectTimeout(8000); c.setReadTimeout(8000);
        ByteArrayOutputStream b = new ByteArrayOutputStream(); try (InputStream s = c.getInputStream()) { kopier(s, b); }
        JSONObject r = new JSONObject(b.toString("UTF-8")); String v = r.getString("tag_name").replaceFirst("^v", "");
        if (!v.matches("\\d+\\.\\d+\\.\\d+") || !r.getJSONArray("assets").toString().contains(".apk")) return;
        String[] n = v.split("\\."); int k = Integer.parseInt(n[0]) * 10000 + Integer.parseInt(n[1]) * 100 + Integer.parseInt(n[2]);
        if (k > BuildConfig.VERSION_CODE) web.postDelayed(() -> js("window.__fjNy&&__fjNy('" + v + "')"), 2500);
      } catch (Exception e) { /* uten nett: prøv neste gang */ }
    }).start();
  }

  @Override protected void onActivityResult(int kode, int res, Intent d) {
    super.onActivityResult(kode, res, d);
    if (kode == VELG) {
      List<Uri> l = new ArrayList<>();
      if (res == RESULT_OK) {
        if (d != null && d.getClipData() != null && d.getClipData().getItemCount() > 0 && (d.getData() == null || d.getClipData().getItemCount() > 1)) for (int i = 0; i < d.getClipData().getItemCount(); i++) { Uri u = d.getClipData().getItemAt(i).getUri(); if (u != null) l.add(u); }
        else if (d != null && d.getData() != null) l.add(d.getData());
        if (l.isEmpty() && foto != null) l.add(foto);
      }
      if (foto != null && !l.contains(foto)) try { getContentResolver().delete(foto, null, null); } catch (RuntimeException e) { /* tomt bilde, uten betydning */ }
      foto = null; if (velger != null) velger.onReceiveValue(l.isEmpty() ? null : l.toArray(new Uri[0])); velger = null;
    } else if (kode == LAGRE) {
      Uri u = res == RESULT_OK && d != null ? d.getData() : null; File f = ut;
      if (u == null || f == null) { ferdig(false); return; }
      new Thread(() -> { try (InputStream a = new FileInputStream(f); OutputStream b = getContentResolver().openOutputStream(u, "wt")) { kopier(a, b); ferdig(true); } catch (Exception e) { js("window.__fjMelding&&__fjMelding('Filen ble ikke lagret. Velg en annen mappe.')"); ferdig(false); } finally { f.delete(); } }).start();
    }
  }

  @Override @SuppressWarnings("deprecation") public void onBackPressed() {
    if (web.getUrl() != null && !web.getUrl().startsWith(START) && web.canGoBack()) { web.goBack(); return; }
    web.evaluateJavascript("!!(window.__fjTilbake&&__fjTilbake())", s -> { if (!"true".equals(s)) moveTaskToBack(true); });
  }

  /** Det nettappen kan be Android om. Bare appens egne filer lastes, så ingen andre når dette. */
  class Bro {
    @JavascriptInterface public String neste() { synchronized (inn) { String s = ko.poll(); return s == null ? "" : s; } }
    @JavascriptInterface public String versjon() { return BuildConfig.VERSION_NAME; }
    @JavascriptInterface public boolean start() { try { File d = new File(getCacheDir(), "ut"); d.mkdirs(); ut = new File(d, System.currentTimeMillis() + ".tmp"); utStrom = new FileOutputStream(ut); return true; } catch (IOException e) { return false; } }
    @JavascriptInterface public boolean del(String b64) { try { utStrom.write(Base64.decode(b64, Base64.DEFAULT)); return true; } catch (Exception e) { return false; } }
    @JavascriptInterface public void lagre(String navn, String type) { runOnUiThread(() -> { try { utStrom.close(); startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(type).putExtra(Intent.EXTRA_TITLE, navn), LAGRE); } catch (Exception e) { ferdig(false); } }); }
    @JavascriptInterface public void skrivUt(String navn, double b, double h, boolean farge) { runOnUiThread(() -> { try { utStrom.close(); utskrift(ut, navn, b, h, farge); ferdig(true); } catch (Exception e) { ferdig(false); } }); }
    @JavascriptInterface public void nyVersjon() { runOnUiThread(() -> aapne(Uri.parse("https://github.com/" + REPO + "/releases/latest"))); }
  }

  void utskrift(File f, String navn, double b, double h, boolean farge) {
    PrintAttributes.MediaSize[] iso = { PrintAttributes.MediaSize.ISO_A4, PrintAttributes.MediaSize.ISO_A3, PrintAttributes.MediaSize.ISO_A2, PrintAttributes.MediaSize.ISO_A1, PrintAttributes.MediaSize.ISO_A0, PrintAttributes.MediaSize.NA_LETTER };
    int w = (int) Math.round(b / .0254), l = (int) Math.round(h / .0254); PrintAttributes.MediaSize m = null;
    for (PrintAttributes.MediaSize x : iso) if (Math.abs(x.getWidthMils() - w) < 60 && Math.abs(x.getHeightMils() - l) < 60) m = x;
    if (m == null) m = new PrintAttributes.MediaSize("fj" + w + "x" + l, Math.round(b) + " x " + Math.round(h) + " mm", w, l);
    PrintAttributes a = new PrintAttributes.Builder().setMediaSize(m).setMinMargins(PrintAttributes.Margins.NO_MARGINS).setColorMode(farge ? PrintAttributes.COLOR_MODE_COLOR : PrintAttributes.COLOR_MODE_MONOCHROME).build();
    ((PrintManager) getSystemService(PRINT_SERVICE)).print(navn, new PrintDocumentAdapter() {
      @Override public void onLayout(PrintAttributes o, PrintAttributes n, CancellationSignal c, LayoutResultCallback k, Bundle x) { if (c.isCanceled()) { k.onLayoutCancelled(); return; } k.onLayoutFinished(new PrintDocumentInfo.Builder(navn).setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT).setPageCount(PrintDocumentInfo.PAGE_COUNT_UNKNOWN).build(), !n.equals(o)); }
      @Override public void onWrite(PageRange[] r, ParcelFileDescriptor d, CancellationSignal c, WriteResultCallback k) { try (InputStream i = new FileInputStream(f); OutputStream o = new FileOutputStream(d.getFileDescriptor())) { kopier(i, o); k.onWriteFinished(new PageRange[] { PageRange.ALL_PAGES }); } catch (IOException e) { k.onWriteFailed(e.getMessage()); } }
      @Override public void onFinish() { f.delete(); }
    }, a);
  }
}
