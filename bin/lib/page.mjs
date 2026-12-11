// What the two generated pages share: the project status page (bin/lib/dashboard.mjs) and the Jairus home page
// (bin/lib/home.mjs). Plain HTML, no server: each page polls a small stamp script next to it and reloads itself when
// the stamp changes, which works from file://.
import path from 'node:path';

export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const when = (iso) => (iso ? `<time datetime="${esc(iso)}">${esc(String(iso).replace('T', ' ').replace(/(\.\d+)?Z$/, ' UTC'))}</time>` : '');
/** A file:// URL for a local path (forward slashes, spaces encoded), for links between the pages and for the terminal. */
export const fileUrl = (p) => `file:///${path.resolve(p).split(path.sep).join('/').replace(/^\/+/, '')}`.replace(/ /g, '%20');

export const STYLE = `:root{--bg:#f6f7f9;--panel:#fff;--ink:#14171f;--muted:#5d6475;--line:#e3e6ec;--accent:#4f46e5;--accent-soft:#eef0ff;--ok:#16794c;--ok-soft:#e5f5ec;--warn:#a15c00;--warn-soft:#fff4e0;--bad:#b42318;--bad-soft:#fdecea;--radius:14px;--shadow:0 1px 2px rgba(16,24,40,.06),0 1px 3px rgba(16,24,40,.08)}
@media (prefers-color-scheme:dark){:root{--bg:#0f1115;--panel:#171a21;--ink:#e8eaf0;--muted:#9aa1b2;--line:#2a2f3a;--accent:#8b85ff;--accent-soft:#25234a;--ok:#4cc38a;--ok-soft:#10291d;--warn:#f0b250;--warn-soft:#2e2310;--bad:#ff7a6e;--bad-soft:#331513;--shadow:none}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:1240px;margin:0 auto;padding:24px 20px 48px}
a{color:var(--accent)}
h1,h2,h3,h4{margin:0;line-height:1.25}h2{font-size:17px;margin-bottom:12px}h3{font-size:14px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted)}
code{font:12.5px/1.4 ui-monospace,SFMono-Regular,Consolas,monospace;overflow-wrap:anywhere}
.panel{background:var(--panel);border:1px solid var(--line);border-radius:var(--radius);padding:18px 20px;box-shadow:var(--shadow)}
.top{display:flex;gap:16px;align-items:flex-start;justify-content:space-between;flex-wrap:wrap;margin-bottom:20px}
.brand{display:flex;gap:14px;align-items:center}.mark{width:44px;height:44px;border-radius:12px;background:var(--accent);color:#fff;display:grid;place-items:center;font-weight:700;font-size:20px}
.brand h1{font-size:24px}.brand p{margin:2px 0 0;color:var(--muted)}
.meta{display:flex;gap:8px;align-items:center;flex-wrap:wrap;color:var(--muted);font-size:13px}
.pill{border:1px solid var(--line);border-radius:999px;padding:3px 10px;background:var(--panel)}a.pill{text-decoration:none;color:var(--accent)}
.live{cursor:pointer;font:inherit;color:inherit}.live .led{display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--ok);margin-right:6px;vertical-align:1px}.live[aria-pressed=false] .led{background:var(--muted)}
.hero{display:grid;grid-template-columns:1fr auto;gap:16px;margin-bottom:16px}
.next .eyebrow{font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:.06em;color:var(--accent)}
.next h2{font-size:22px;margin:6px 0 4px}.next p{margin:0 0 10px;color:var(--muted)}
.run{display:inline-flex;gap:8px;align-items:center;background:var(--accent-soft);border-radius:10px;padding:8px 12px}.run code{font-size:14px;color:var(--ink)}
.alerts{margin:12px 0 0;padding:0;list-style:none;display:grid;gap:6px}.alerts li{border-radius:10px;padding:8px 12px;font-size:14px}
.alerts .blocker{background:var(--bad-soft);color:var(--bad)}.alerts .note{background:var(--warn-soft);color:var(--warn)}
.progress{display:flex;gap:16px;align-items:center;min-width:250px}.progress p{margin:0;color:var(--muted);font-size:14px}.progress strong{display:block;color:var(--ink);font-size:18px}
.ring{width:110px;height:110px}.ring circle{fill:none;stroke-width:12}.ring-track{stroke:var(--line)}.ring-value{stroke:var(--accent);stroke-linecap:round;transform:rotate(-90deg);transform-origin:50% 50%}
.ring-num{font-size:24px;font-weight:700;text-anchor:middle;fill:var(--ink)}.ring-sub{font-size:12px;text-anchor:middle;fill:var(--muted)}
.journey{display:grid;grid-template-columns:repeat(6,1fr);gap:0;margin:0 0 16px;padding:18px 12px;list-style:none}
.step{display:flex;flex-direction:column;align-items:center;text-align:center;position:relative;padding:0 6px}
.step:not(:last-child)::after{content:"";position:absolute;top:17px;left:calc(50% + 22px);right:calc(-50% + 22px);height:2px;background:var(--line)}
.step.done:not(:last-child)::after{background:var(--ok)}
.dot{width:36px;height:36px;border-radius:50%;display:grid;place-items:center;font-weight:700;border:2px solid var(--line);background:var(--panel);color:var(--muted);margin-bottom:8px}
.step.done .dot{background:var(--ok);border-color:var(--ok);color:#fff}.step.current .dot{border-color:var(--accent);color:var(--accent);box-shadow:0 0 0 5px var(--accent-soft)}
.step .label{font-weight:600;font-size:14px}.step .detail{font-size:12.5px;color:var(--muted)}.step.upcoming .label{color:var(--muted)}
.board-head{display:flex;justify-content:space-between;align-items:baseline;gap:12px;flex-wrap:wrap;margin-bottom:12px}.board-head p{margin:0;color:var(--muted);font-size:13px}
.board{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-bottom:16px}
.lane{background:var(--bg);border:1px solid var(--line);border-radius:var(--radius);padding:12px;display:flex;flex-direction:column;gap:10px;min-height:120px}
.lane h3{display:flex;justify-content:space-between}.count{background:var(--panel);border:1px solid var(--line);border-radius:999px;padding:0 8px;font-size:12px}
.empty{color:var(--muted);font-size:13px;margin:4px 0}
.card{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:12px;box-shadow:var(--shadow);display:flex;flex-direction:column;gap:8px}
.card header{display:flex;flex-direction:column;gap:2px}.card h4{font-size:15px}.card header code{color:var(--muted);font-size:11.5px}
.chips{display:flex;gap:6px;flex-wrap:wrap}.chip{font-size:11.5px;border-radius:6px;padding:1px 7px;background:var(--accent-soft);color:var(--accent);font-weight:600}.chip.quiet{background:transparent;border:1px solid var(--line);color:var(--muted);font-weight:500}
.chip.type-starter-gap{background:var(--warn-soft);color:var(--warn)}
.track{display:flex;gap:3px;margin:0;padding:0;list-style:none}.track li{flex:1;height:5px;border-radius:3px;background:var(--line)}.track li.past{background:var(--ok)}.track li.now{background:var(--accent)}
.flag{font-size:12.5px;font-weight:600}.flag.ready{color:var(--ok)}.flag.wait{color:var(--muted);font-weight:500}.flag.stage{color:var(--accent)}.flag.gap{color:var(--warn)}
details summary{cursor:pointer;color:var(--muted);font-size:13px}details p{margin:8px 0 0;font-size:13.5px}
.history{margin:8px 0 0;padding-left:16px;font-size:12.5px;color:var(--muted)}.history span{color:var(--ink)}
.muted{color:var(--muted)}
.cols{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:16px}
.checks{list-style:none;margin:0;padding:0;display:grid;gap:2px}.checks li{display:grid;grid-template-columns:28px 1fr auto;gap:8px;align-items:center;padding:6px 0;border-bottom:1px solid var(--line);font-size:14px}.checks li:last-child{border-bottom:0}
.ico{width:22px;height:22px;border-radius:50%;display:grid;place-items:center;font-size:12px;font-weight:700;background:var(--line);color:var(--muted)}
.s-done .ico{background:var(--ok);color:#fff}.s-failed .ico{background:var(--bad);color:#fff}.s-deferred .ico{background:var(--warn-soft);color:var(--warn)}
.checks .st{font-size:12.5px;color:var(--muted);text-align:right}.s-failed .st{color:var(--bad);font-weight:600}
.checks .id{color:var(--muted);font-size:12px;margin-right:6px}
.pre td,.pre th{padding:7px 6px;border-bottom:1px solid var(--line);text-align:left;font-size:13.5px;vertical-align:top}.pre{width:100%;border-collapse:collapse}.pre th{color:var(--muted);font-weight:600;font-size:12px;text-transform:uppercase;letter-spacing:.04em}
.tag{font-size:12px;border-radius:6px;padding:1px 7px;font-weight:600}.tag.open{background:var(--warn-soft);color:var(--warn)}.tag.done{background:var(--ok-soft);color:var(--ok)}.tag.acknowledged{background:var(--line);color:var(--muted)}
.timeline{list-style:none;margin:0;padding:0}.timeline li{display:grid;grid-template-columns:150px 1fr;gap:12px;padding:9px 0;border-bottom:1px solid var(--line);font-size:14px}.timeline li:last-child{border-bottom:0}
.timeline .when{color:var(--muted);font-size:13px}.timeline .what strong{font-weight:600}.timeline .then{color:var(--muted);font-size:13px}
footer{color:var(--muted);font-size:12.5px;margin-top:20px;display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap}
.projects{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(320px,100%),1fr));gap:12px;margin-bottom:16px}
.project{display:flex;flex-direction:column;gap:10px}.project h3{font-size:17px;text-transform:none;letter-spacing:0;color:var(--ink)}.project p{margin:0}
.bar{height:8px;border-radius:4px;background:var(--line);overflow:hidden}.bar span{display:block;height:100%;background:var(--accent)}
.row{display:flex;justify-content:space-between;gap:10px;align-items:baseline;flex-wrap:wrap;font-size:13.5px}
.gone{opacity:.7;border-style:dashed}
.project,.panel{min-width:0}.pre td{overflow-wrap:anywhere}
.getting{list-style:none;margin:0;padding:0;display:grid;gap:4px}.gs{display:grid;grid-template-columns:30px 1fr;gap:10px;padding:12px 0;border-bottom:1px solid var(--line)}.gs:last-child{border-bottom:0}.gs p{margin:2px 0 8px;font-size:14px}.gs .st{font-size:12.5px;color:var(--muted)}\n.gs.done .ico{background:var(--ok);color:#fff}.gs.failed .ico{background:var(--bad);color:#fff}.gs.current .ico{background:var(--accent);color:#fff}.gs.current .st{color:var(--accent);font-weight:600}.gs.failed .st{color:var(--bad);font-weight:600}.gs.done p{margin-bottom:0}\n.say{display:flex;flex-direction:column;gap:6px;align-items:flex-start}.run span{color:var(--muted);font-size:13px}.copy{font:inherit;font-size:12px;border:1px solid var(--line);background:var(--panel);color:var(--accent);border-radius:6px;padding:1px 8px;cursor:pointer}\n.signin{margin:6px 0 0;padding-left:18px;font-size:13.5px}.join{margin:8px 0 0;padding-left:20px;font-size:14px;display:grid;gap:8px}.join .say{margin-top:6px}\n.handoff{font-size:12.5px;border-radius:8px;padding:5px 8px;background:var(--accent-soft);display:flex;gap:6px;align-items:baseline}.handoff span{font-weight:700;color:var(--accent)}.handoff.who-agent{background:var(--ok-soft)}.handoff.who-agent span{color:var(--ok)}.handoff.planned{background:transparent;border:1px dashed var(--line);color:var(--muted)}\n.youlist{list-style:none;margin:0;padding:0;display:grid;gap:8px}.youlist li{border-left:3px solid var(--accent);padding:4px 10px;font-size:14px}.youlist li.blocker{border-color:var(--bad);color:var(--bad)}.youlist .run{margin-top:4px}\n.phases{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}.phase{border:1px solid var(--line);border-radius:12px;padding:12px;background:var(--bg)}.phase.current{border-color:var(--accent);box-shadow:0 0 0 3px var(--accent-soft)}.phase.done{opacity:.75}.phase p{margin:2px 0 8px;font-size:13px}.phase ol{margin:0;padding-left:18px;display:grid;gap:6px;font-size:13.5px}.phase li.planned{color:var(--muted)}.phase .st{color:var(--accent);font-size:12.5px;font-weight:600}.gates{font-size:12px;white-space:nowrap}\n@media (max-width:820px){.phases{grid-template-columns:1fr}}\n.fixes{margin:8px 0 0;padding-left:18px;font-size:13.5px;color:var(--bad)}.fixes div{color:var(--ink)}.start summary{font-size:14px;color:var(--ok)}\n@media (max-width:980px){.board{grid-template-columns:repeat(2,minmax(0,1fr))}.cols{grid-template-columns:1fr}}
@media (max-width:680px){.hero{grid-template-columns:1fr}.board{grid-template-columns:1fr}.journey{grid-template-columns:repeat(3,1fr);row-gap:18px}.step:nth-child(3)::after{display:none}.timeline li{grid-template-columns:1fr}}`;

/** The page's script: relative times, and a reload when `stampFile` (polled every 3 s) names a different stamp. */
export const liveScript = (stampFile, scrollKey) => `<script>
(function () {
  var stamp = document.documentElement.getAttribute('data-stamp');
  var store = function (kind) { try { return window[kind]; } catch (e) { return null; } };
  var local = store('localStorage'), session = store('sessionStorage');
  var btn = document.querySelector('.live');
  var live = !(local && local.getItem('jairus-dashboard-live') === 'off');
  var show = function () { btn.setAttribute('aria-pressed', String(live)); btn.querySelector('.live-text').textContent = live ? 'Live' : 'Paused'; };
  btn.addEventListener('click', function () { live = !live; if (local) local.setItem('jairus-dashboard-live', live ? 'on' : 'off'); show(); });
  show();
  if (session && session.getItem('${scrollKey}')) { window.scrollTo(0, Number(session.getItem('${scrollKey}'))); session.removeItem('${scrollKey}'); }
  var ago = function (d) {
    var s = Math.round((Date.now() - d.getTime()) / 1000);
    if (s < 45) return 'just now';
    if (s < 3600) return Math.round(s / 60) + ' min ago';
    if (s < 86400) return Math.round(s / 3600) + ' h ago';
    return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  };
  var times = function () {
    document.querySelectorAll('time[datetime]').forEach(function (t) {
      var d = new Date(t.getAttribute('datetime'));
      if (isNaN(d)) return;
      t.title = d.toLocaleString();
      t.textContent = ago(d);
    });
  };
  times();
  setInterval(times, 30000);
  setInterval(function () {
    if (!live || document.hidden) return;
    var s = document.createElement('script');
    s.src = '${stampFile}?t=' + Date.now();
    s.onload = function () {
      s.remove();
      if (window.__jairusStamp && window.__jairusStamp !== stamp) {
        if (session) session.setItem('${scrollKey}', String(window.scrollY));
        location.reload();
      }
    };
    s.onerror = function () { s.remove(); };
    document.head.appendChild(s);
  }, 3000);
})();
</script>`;


/** A command with a Copy button (the button needs COPY_SCRIPT on the page). */
export const copyable = (text) => `<code class="cp">${esc(text)}</code><button class="copy" type="button" data-copy="${esc(text)}" aria-label="Copy ${esc(text)}">Copy</button>`;

/** A command as each tool spells it (machine.mjs → spell), one line per spelling. */
export const howTo = (say) => `<div class="say">${say.map((s) => `<div class="run"><span>${esc(s.where)}: ${s.how === 'type' ? 'type' : 'ask it to run'}</span> ${copyable(s.say)}</div>`).join('')}</div>`;

/** The Copy buttons. */
export const COPY_SCRIPT = `<script>
(function () {
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('button.copy');
    if (!b) return;
    var text = b.getAttribute('data-copy');
    var done = function () { b.textContent = 'Copied'; setTimeout(function () { b.textContent = 'Copy'; }, 1500); };
    var fallback = function () { var t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); done(); } catch (x) {} t.remove(); };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, fallback); else fallback();
  });
})();
</script>`;
