# Prøver appen i en Android-emulator: åpne PDF fra annen app, lagre, skriv ut og tilbakeknappen.
import subprocess as sp, time, json, sys, re, urllib.request, os, asyncio
import websockets
PK = 'no.fjaerem.pdf'
def adb(*a, b=False):
    r = sp.run(['adb', *a], capture_output=True); return r.stdout if b else r.stdout.decode(errors='replace') + r.stderr.decode(errors='replace')
def sh(c): return adb('shell', c)
def bilde(n): open(f'skjerm/{n}.png', 'wb').write(adb('exec-out', 'screencap', '-p', b=True))
def topp(): m = re.search(r'topResumedActivity=.*', sh('dumpsys activity activities')); return m.group(0) if m else ''
def side():
    pid = sh(f'pidof {PK}').strip(); adb('forward', 'tcp:9222', f'localabstract:webview_devtools_remote_{pid}'); return json.load(urllib.request.urlopen('http://127.0.0.1:9222/json'))[0]
def js(k):
    async def f():
        async with websockets.connect(side()['webSocketDebuggerUrl'], max_size=None, origin=None) as w:
            await w.send(json.dumps({'id': 1, 'method': 'Runtime.evaluate', 'params': {'expression': k, 'awaitPromise': True, 'returnByValue': True, 'userGesture': True}})); return json.loads(await w.recv())['result']
    return asyncio.run(f())
def trykk(t):
    sh('uiautomator dump /sdcard/u.xml'); x = sh('cat /sdcard/u.xml')
    for n in re.findall(r'<node [^>]*>', x):
        if re.search(rf'(?:text|content-desc)="(?:{t})"', n): a = [int(v) for v in re.search(r'bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', n).groups()]; sh(f'input tap {(a[0]+a[2])//2} {(a[1]+a[3])//2}'); return True
    print('fant ikke', t, re.findall(r'text="([^"]+)"', x)[:30]); return False
feil = []
def sjekk(n, ok, d=''): print(('OK   ' if ok else 'FEIL ') + n, d, flush=True); ok or feil.append(n)
os.makedirs('skjerm', exist_ok=True)
print(adb('install', '-r', '-t', sys.argv[1]))
sjekk('Står i «Åpne med»', PK in sh('cmd package query-activities --brief -a android.intent.action.VIEW -d content://x/y.pdf -t application/pdf'))
sjekk('Står i «Del»', PK in sh('cmd package query-activities --brief -a android.intent.action.SEND -t application/pdf'))
sh(f'am start -W -n {PK}/.MainActivity'); time.sleep(12); bilde('1-start'); sjekk('Starter', 'Fjærem PDF' in side()['title'], side()['title'])
adb('push', 'test/prove.pdf', '/sdcard/Download/prove.pdf'); sh('content call --uri content://media --method scan_volume --arg external_primary'); time.sleep(4)
ut = sh("content query --uri content://media/external/file --projection _id:_display_name | grep prove.pdf"); print(ut); fid = re.search(r'_id=(\d+)', ut).group(1)
sh('am start -W -n com.google.android.documentsui/com.android.documentsui.files.FilesActivity'); time.sleep(5); bilde('2a-filer')
print('trykk pdf', trykk('prove.pdf')); time.sleep(4); bilde('2b-velg'); print(topp())
if PK not in topp(): print('velg app', trykk('Fjærem PDF')); time.sleep(2); (PK in topp()) or print('åpne', trykk('Just once|Open|OPEN|JUST ONCE'))
time.sleep(10); bilde('2-aapnet'); print(sh('logcat -d -s FjaeremPDF:E')[-1500:])
sjekk('Åpner PDF fra annen app', 'prove.pdf' in side()['title'], side()['title'])
js("document.querySelector('#bPages').click()"); time.sleep(3); bilde('3-sider'); sh('input keyevent 4'); time.sleep(2); sjekk('Tilbake lukker sidevisningen', js("document.querySelector('#org').hidden")['result'].get('value') is True)
js("document.querySelector('#bSave').click()"); time.sleep(1); js("document.querySelector('dialog [value=final]').click()"); time.sleep(8); bilde('4-lagre'); t = topp(); sjekk('Lagre åpner Android sin dialog', 'documentsui' in t, t)
trykk('SAVE|Save'); time.sleep(6)
bilde('5-lagret'); m = js("document.querySelector('#toast').textContent")['result'].get('value'); f = sh('ls -la /sdcard/Download'); sjekk('Filen er lagret', 'Lagret' in str(m) and f.count('prove') > 1, f'{m} | {f}')
js("document.querySelector('#bPrint').click()"); time.sleep(3); bilde('6-skrivut'); js("document.querySelector('dialog [value=print]').click()"); time.sleep(12); bilde('7-skriver'); t = topp(); sjekk('Skriv ut åpner Android sin skriverdialog', 'printspooler' in t, t); sh('input keyevent 4'); time.sleep(3)
js("document.querySelector('[data-tool=image]').click()"); time.sleep(4); bilde('8-bilde'); t = topp(); sjekk('Bildevelgeren åpner', PK not in t, t)
import glob, base64, io
from PIL import Image
for f in sorted(glob.glob('skjerm/*.png')):
    try: im = Image.open(f).convert('RGB'); im.thumbnail((400, 900)); o = io.BytesIO(); im.save(o, 'JPEG', quality=45); print('BILDE', os.path.basename(f)[:-4], base64.b64encode(o.getvalue()).decode())
    except Exception as e: print(f, e)
print(sh('logcat -d -s AndroidRuntime:E chromium:E')[-2500:]); print('FEILET: ' + ', '.join(feil) if feil else 'ALT OK'); sys.exit(bool(feil))
