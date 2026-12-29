"""Run the same interaction tests on a staged project subpath and the published site."""
import argparse
import re
import subprocess
import json
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import shutil
import sys
import tempfile
from threading import Thread
from urllib.request import urlopen
from playwright.sync_api import sync_playwright, expect

sys.path.insert(0, str(Path(__file__).resolve().parent))
from release import WEB, ROOT, get


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args):
        pass


def check(browser,url,w,h,out):
    errors=[]
    seen=set()

    def open_page():
        page=browser.new_page(viewport=dict(width=w,height=h),has_touch=w<=390)
        page.set_default_timeout(10000)
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.on('console',lambda m:errors.append(m.text) if m.type in ('warning','error') else None)
        page.on('requestfailed',lambda r:errors.append(r.url) if r.failure!='net::ERR_ABORTED' else None)
        page.on('response',lambda r:seen.add(r.url) if r.ok or r.status==304 else errors.append(str(r.status)))
        return page,page.locator

    page,L=open_page()

    def click(id):
        L('#'+id).click()

    def layout():
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        assert not errors,errors

    def ready():
        expect(L('#peak')).to_have_text('0.700',timeout=15000)
        expect(L('#versus')).to_contain_text('1.950')
        expect(L('#pick')).to_have_value('7')
        expect(L('#csv')).to_be_enabled()
        expect(L('#a svg')).to_be_visible()
        layout()

    def download(id):
        with page.expect_download() as d:
            L('#'+id).press('Enter') if id=="job" and w!=768 else click(id)
        return d.value.path().read_bytes()

    def verify():
        page.wait_for_timeout(350)
        with tempfile.TemporaryDirectory() as tmp:
            j=Path(tmp)/'job.json'
            f=Path(tmp)/'plan.json'
            j.write_bytes(download('job'))
            f.write_bytes(download('report'))
            subprocess.run([sys.executable,'-I','-B',str(ROOT/'certify.py'),str(j),str(f)],check=True,stdout=subprocess.PIPE)
            if json.loads(f.read_bytes())['result']['ok']:
                assert download('csv')==subprocess.check_output(['node',str(ROOT/'cli.mjs'),'csv',str(j)])
            else:
                expect(L('#csv')).to_be_disabled()
            return json.loads(f.read_bytes())['result']

    page.goto(url,wait_until='networkidle')
    ready()
    page.screenshot(path=out/f'en-{w}.png',full_page=True)
    if w<=390:
        L('#lang').tap()
    else:
        click('lang')
    expect(L('h1')).to_contain_text('预算')
    layout()
    page.mouse.move(0,0)
    page.wait_for_timeout(250)
    page.screenshot(path=out/f'zh-{w}.png',full_page=True)
    assert download('report')==get('evidence/plan.json')
    assert verify()['values'][7]==11
    click('help')
    expect(L('#guide')).to_be_visible()
    page.keyboard.press('Escape')
    L('#down').press('Enter')
    r=verify()
    assert r['values'][7]==10 and r['error']==5450 and r['peak']==700
    click('free')
    click('rank')
    L('#body button').first.press('Space')
    expect(L('#pick')).to_have_value('8')
    L('#pick').select_option('3')
    click('down')
    r=verify()
    assert r['error']==5550 and r['peak']==700
    click('unlock')
    click('lang')
    click('edit')
    L('#file').set_input_files(dict(name='bad.json',mimeType='application/json',buffer=b'{"rows":[],"rows":[]}'))
    expect(L('#bad')).to_contain_text('keys')
    expect(L('#apply')).to_be_disabled()
    L('#data').fill('id,amount,rank,lock\na,1.0001,1,free')
    click('apply')
    expect(L('#bad')).to_contain_text('format')
    L('#file').set_input_files(str(ROOT/'examples/conflict.csv'))
    expect(L('#data')).to_have_value('id,amount,rank,lock\nBooth,2.150,2,up\nPower,0.300,1,up\n')
    click('apply')
    expect(L('#error')).to_contain_text('Reachable')
    assert not verify()['ok']
    layout()
    click('unlock')
    assert verify()['target']==2
    click('edit')
    L('#data').fill('id\tamount\trank\tlock\n测试\t-0.500\t2\tfree\nLine2\t1.000\t1\tfree')
    click('apply')
    assert verify()['values']==[0,1]
    layout()
    click('edit')
    L('#file').set_input_files(str(ROOT/'examples/festival.json'))
    expect(L('#data')).to_have_value(re.compile('.*Lighting.*',re.S))
    click('apply')
    click('edit')
    L('#data').fill('id,amount,rank,lock\n'+''.join(f'Item{i},999999999.500,{401-i},free\n' for i in range(1,401)))
    click('apply')
    expect(L('#total')).to_have_text('399999999800')
    expect(L('#body tr')).to_have_count(400)
    layout()
    click('reset')
    ready()
    page.reload(wait_until='networkidle')
    ready()
    assert all(url+f in seen for f in WEB if f not in ('.nojekyll','LICENSE','index.html'))
    assert all(u.startswith(url) for u in seen),seen
    assert not errors,errors
    page.close()
    print('PASS',w,h,'EN ZH, locks, keyboard, independent certificates, CSV, CLI parity, invalid, blocked, 400 rows, reload, console',flush=True)


def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('output',type=Path)
    ap.add_argument('--live',action='store_true')
    args=ap.parse_args()
    args.output.mkdir(parents=True,exist_ok=False)
    with tempfile.TemporaryDirectory() as temp, sync_playwright() as pw:
        if args.live:
            url='https://loaff123.github.io/carrypair/'
        else:
            stage=Path(temp)/'carrypair'
            stage.mkdir()
            for f in WEB:
                (stage/f).parent.mkdir(exist_ok=True,parents=True)
                shutil.copyfile(ROOT/f,stage/f)
            srv=ThreadingHTTPServer(('127.0.0.1',0),lambda *a:Quiet(*a,directory=temp))
            Thread(target=srv.serve_forever,daemon=True).start()
            url=f'http://127.0.0.1:{srv.server_port}/carrypair/'
        for f in WEB:
            if f!='.nojekyll':
                with urlopen(url+('' if f=='index.html' else f),timeout=25) as r:
                    assert r.read()==get(f),f
        browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
        if not args.live:
            p=browser.new_page()
            p.route('**/examples/festival.json',lambda route:route.fulfill(status=200,body='broken'))
            p.goto(url)
            expect(p.locator("#error")).to_contain_text("Demo unavailable")
            expect(p.locator('#reset')).to_be_disabled()

            p.unroute('**/examples/festival.json')
            p.reload()
            expect(p.locator('#peak')).to_have_text('0.700')
            p.close()
        print(url,browser.version,flush=True)
        for w,h in [(1366,900),(390,844),(320,720),(768,1024)]:
            check(browser,url,w,h,args.output)
        browser.close()
        if not args.live:
            srv.shutdown()
            srv.server_close()


if __name__=='__main__':
    main()
