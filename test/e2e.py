"""End-to-end check against a local `wrangler dev`. Usage: python3 test/e2e.py http://localhost:8799 <folder with 0.jpg cover and 1.jpg..N.jpg>"""
import sys, re, json, glob
from playwright.sync_api import sync_playwright
B, IMG = sys.argv[1], sys.argv[2]; OUT = sys.argv[3] if len(sys.argv) > 3 else '/tmp'
pages = [f'{IMG}/{i}.jpg' for i in range(1, 24)]
bad = []
def ok(c, t):
    print('ok  ' if c else 'FAIL', t); c or bad.append(t)
with sync_playwright() as p:
    br = p.chromium.launch(); errs = []
    def ctx(w, h, **k):
        c = br.new_context(viewport={'width': w, 'height': h}, **k); g = c.new_page(); g.on('pageerror', lambda e: errs.append(str(e))); return g
    ad = ctx(1280, 900); ad.goto(B + '/admin'); ad.fill('#stu', 'Test Studio'); ad.click('#setup button'); ad.wait_for_selector('#new')
    ad.click('#new'); ad.fill('#fn', 'Test Couple'); ad.fill('#fd', 'Couple album'); ad.click('#af button'); ad.wait_for_selector('#files')
    def up(files, v):
        ad.set_input_files('#files', files); ad.set_input_files('#cov', f'{IMG}/0.jpg'); ad.click('#up .red'); ad.wait_for_function(f"document.querySelector('#msg').textContent.includes('Version {v} is live')", timeout=90000)
    ad.set_input_files('#files', pages[12:]); up(pages[:12], 1)
    link = ad.inner_text('.link'); pid = link.split('/')[-1]; ok(re.match(B + r'/p/[\w-]{22}$', link), 'client link made'); ad.screenshot(path=OUT + '/a1.png')
    A = f'{B}/api/p/{pid}'
    d = ctx(1280, 860); d.goto(link); d.wait_for_selector('#thumbs button'); d.wait_for_timeout(1500)
    r = d.evaluate("[...document.querySelectorAll('#thumbs img')].slice(0,6).map(i=>[i.getBoundingClientRect().width/i.getBoundingClientRect().height, i.naturalWidth/i.naturalHeight])"); ok(all(abs(a - b) < .06 for a, b in r), f'thumbnails keep their shape {r[1]}')
    ok(d.locator('#thumbs button').count() == 24, '24 thumbnails'); ok(d.inner_text('#thumbs button:nth-child(24)').strip() == '46-47', 'page order and labels')
    def tap(g, s, x, y):
        b = g.locator(f'.pg[data-i="{s}"]').bounding_box(); g.mouse.click(b['x'] + b['width'] * x, b['y'] + b['height'] * y)
    d.click('#thumbs [data-g="6"]'); d.wait_for_timeout(900); tap(d, 6, .25, .4); d.wait_for_selector('#txt'); d.click('[data-k="Zoom in"]'); d.fill('#txt', 'Closer <b>please</b>'); d.click('[data-done]'); d.wait_for_timeout(500)
    tap(d, 6, .8, .5); d.wait_for_selector('#txt'); d.click('[data-k="Swap photos"]'); d.click('[data-sw]'); d.click('#next'); d.wait_for_timeout(900); tap(d, 7, .3, .5); d.wait_for_timeout(1000); d.click('[data-done]'); d.wait_for_timeout(400)
    d.click('#mCirc'); b = d.locator('.pg[data-i="6"]').bounding_box(); d.mouse.move(b['x'] + b['width'] * .4, b['y'] + 40); d.mouse.down(); d.mouse.move(b['x'] + b['width'] * .6, b['y'] + 200, steps=4); d.mouse.up(); d.wait_for_selector('#txt'); d.fill('#txt', 'Who is this?'); d.wait_for_timeout(1300)
    ok(d.locator('#list b', has_text='please').count() == 0, 'client text is not treated as HTML'); d.screenshot(path=OUT + '/d1.png')
    m = ctx(390, 800, has_touch=True, is_mobile=True); m.goto(link); m.wait_for_selector('#thumbs button'); m.wait_for_timeout(900)
    ok('(3)' in m.inner_text('#send'), 'spouse on a phone sees all 3 saved comments'); m.click('#thumbs [data-g="2"]'); m.wait_for_timeout(900); tap(m, 2, .5, .5); m.wait_for_selector('#txt'); m.fill('#txt', 'Phone comment'); m.click('[data-done]'); m.wait_for_timeout(500)
    ok(m.evaluate('document.documentElement.scrollWidth') <= 390, 'phone has no sideways scroll'); m.screenshot(path=OUT + '/m1.png')
    R = d.request; J = lambda r: (r.status, r.json())
    st, j = J(R.post(A + '/approve', data={'v': 1, 'who': 'X', 'checked': True})); ok(st == 409, 'cannot approve with open comments')
    d.click('[data-done]'); d.fill('#gtx', 'Love it overall'); d.click('#send'); d.click('#dGo'); d.wait_for_function("document.querySelector('#note').textContent.includes('were submitted')")
    j = R.get(A).json(); ok(len(j['comments']) == 4 and j['versions'][0]['status'] == 'sent' and len(j['notes']) == 1, '4 comments and note submitted')
    ok(d.locator('#mTap').is_hidden() and d.locator('#list [data-ed]').count() == 0, 'page tools gone after submitting'); n = d.locator('.pin').count(); d.locator('.pg[data-i="6"]').scroll_into_view_if_needed(); tap(d, 6, .1, .1); d.wait_for_timeout(500); ok(d.locator('.pin').count() == n, 'tapping a locked page adds nothing')
    c = {'v': 1, 's': 3, 'x': 5, 'y': 5, 'kind': 'Other', 'body': 'sneak'}
    ok(R.post(A + '/comments', data=c).status == 409, 'server refuses page comment after submit'); ok(R.put(f"{A}/comments/{j['comments'][0]['id']}", data=c).status == 409, 'server refuses edit after submit'); ok(R.delete(f"{A}/comments/{j['comments'][0]['id']}").status == 409, 'server refuses delete after submit')
    d.fill('#gtx', 'Please hurry'); d.click('#gsend'); d.wait_for_function("document.querySelector('#gl').textContent.includes('hurry')"); ok(True, 'general comment still works'); d.screenshot(path=OUT + '/d2.png')
    ad.click('#back'); ad.wait_for_selector('.al'); ok('Changes received' in ad.inner_text('.al'), 'dashboard shows changes received'); ad.click('.al'); ad.wait_for_timeout(700); ad.locator('[data-t]').first.click(); ad.wait_for_timeout(500); ok(ad.locator('.q.done').count() == 1, 'mark done'); ad.screenshot(path=OUT + '/a2.png', full_page=True)
    up(pages, 2)
    m.reload(); m.wait_for_selector('#thumbs button'); ok('version 2' in m.inner_text('#ver') and m.inner_text('#send') == 'Submit changes', 'version 2 opens clean'); m.select_option('#ver', '1'); m.wait_for_timeout(700); ok('previous' in m.inner_text('#note') and m.locator('#thumbs i:not([hidden])').count() == 2 and m.locator('#mTap').is_hidden(), 'previous version shows with its old marks, read only')
    ok(R.post(A + '/comments', data=c).status == 409, 'stale tab cannot post to old version'); m.select_option('#ver', '2'); m.wait_for_timeout(500)
    m.click('#approve'); ok(m.locator('#dGo').is_disabled(), 'approve needs name and checkbox'); m.check('#ck'); m.fill('#who', 'Dana'); m.click('#dGo'); m.wait_for_function("document.querySelector('#note').textContent.includes('Approved for print by Dana')"); m.screenshot(path=OUT + '/m2.png')
    c['v'] = 2; ok(R.post(A + '/comments', data=c).status == 409, 'server refuses page comment after approval'); ok(R.post(A + '/notes', data={'v': 2, 'body': 'thanks'}).status == 200, 'general comment works after approval')
    up(pages, 3); j = R.get(A).json(); ok([v['v'] for v in j['versions']] == [3, 2] and j['versions'][0]['status'] == 'open', 'version 3 reopens comments; only one version back is offered')
    for u in ('albums', 'albums/' + pid): ok(R.get(f'{B}/api/admin/{u}').status == 401, f'{u} needs the studio key')
    ok(R.post(B + '/api/admin/setup', data={'studio': 'x'}).status == 409, 'setup cannot be run twice'); ok(R.post(A + '/comments', data={**c, 'v': 3, 'x': 500}).status == 400, 'bad position refused'); ok(R.post(A + '/comments', data={**c, 'v': 3}, headers={'origin': 'https://evil.example'}).status == 403, 'other sites refused'); ok(R.get(B + '/api/p/' + 'a' * 22).status == 404, 'unknown link')
    ad.click('#del'); ad.click('#dGo'); ad.wait_for_function("document.querySelector('#msg').textContent.includes('deleted')"); ok(R.get(A).status == 404 and R.get(f'{B}/i/{pid}/3/2.jpg').status == 404, 'delete removes album and pictures')
    ok(not errs, f'no page errors {errs}')
print('ALL PASSED' if not bad else f'{len(bad)} FAILED'); sys.exit(bool(bad))
