"""Pruebas de extremo a extremo de Entreno con la plantilla pública (sin datos personales).
Uso: pip install playwright && playwright install chromium && python tests/test_app.py"""
import json, os, subprocess, sys, time
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8799
fallos = []
def ok(cond, msg):
    print(("OK    " if cond else "FALLO ") + msg)
    if not cond: fallos.append(msg)

srv = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--directory", ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=os.environ.get('CHROME') or None)
        pg = b.new_page(viewport={"width": 430, "height": 932}); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        J = lambda s: pg.eval_on_selector(s, "e=>e.click()")
        pg.goto(f"http://localhost:{PORT}/index.html"); pg.wait_for_timeout(500)
        ok(pg.is_visible("[data-a=template]"), "pantalla de inicio")
        J("[data-a=template]"); pg.wait_for_timeout(800)
        ok(pg.is_visible("#tabs"), "plantilla cargada")
        # ir a un lunes con sesión
        J("[data-a=pick]"); pg.wait_for_timeout(400)
        lunes = pg.evaluate("(()=>{const d=new Date();d.setDate(d.getDate()-((d.getDay()+6)%7));return d.toISOString().slice(0,10)})()")
        pg.fill("#anyday", lunes); pg.dispatch_event("#anyday", "change"); pg.wait_for_timeout(600)
        if pg.query_selector("[data-a=nopain]"): J("[data-a=nopain]"); pg.wait_for_timeout(200)
        if pg.query_selector("[data-a=sstart]"): J("[data-a=sstart]"); pg.wait_for_timeout(400)
        ok(pg.is_visible("#scene") and pg.is_visible(".hoyh .num1"), "Hoy muestra la escena y el número principal")
        go = pg.query_selector("#dock .go")
        if go and go.inner_text() == "Anotar":
            J("#dock .go"); pg.wait_for_timeout(400); J("[data-a=ssave]"); pg.wait_for_timeout(500)
        else:
            J("#dock .go"); pg.wait_for_timeout(400)
        ok(pg.query_selector("[data-a=rest-x]") is not None, "marcar serie arranca el descanso")
        ok(pg.evaluate("document.querySelectorAll('.sr.done:not(.warm)').length") >= 1, "serie registrada")
        # borrar y deshacer
        J(".sr.done:not(.warm) [data-a=edit]"); pg.wait_for_timeout(400); J("[data-a=sdel]"); pg.wait_for_timeout(500)
        ok(pg.evaluate("document.querySelectorAll('.sr.done:not(.warm)').length") == 0, "borrar serie")
        J("[data-a=toastact]"); pg.wait_for_timeout(500)
        ok(pg.evaluate("document.querySelectorAll('.sr.done:not(.warm)').length") == 1, "deshacer el borrado")
        # editor de rutina: añadir ejercicio
        J("#tabs [data-tab=cuerpo]"); pg.wait_for_timeout(300); J("[data-a=routine]"); pg.wait_for_timeout(300)
        J("[data-a=sesopen]"); pg.wait_for_timeout(300); J("[data-a=exadd]"); pg.wait_for_timeout(300)
        pg.fill("#exform [name=n]", "Ejercicio de prueba"); J("#exform button[type=submit]"); pg.wait_for_timeout(600)
        ok("Ejercicio de prueba" in pg.inner_text("#view"), "añadir ejercicio a la rutina")
        # molestias: zona nueva que quita un ejercicio y recálculo
        J("[data-a=edback]"); pg.wait_for_timeout(300); J("[data-a=edclose]"); pg.wait_for_timeout(300); J("[data-a=zadd]"); pg.wait_for_timeout(400)
        primero = pg.evaluate("document.querySelector('#zform select').name.slice(3)")
        pg.fill("#zform [name=name]", "zona de prueba"); pg.select_option("#zform select >> nth=0", "skip"); J("#zform button[type=submit]"); pg.wait_for_timeout(600)
        J("#tabs [data-tab=hoy]"); pg.wait_for_timeout(300); J("[data-a=painsheet]"); pg.wait_for_timeout(400)
        pg.eval_on_selector("input[data-z='zona de prueba']", "e=>{e.value=8;e.dispatchEvent(new Event('input',{bubbles:true}))}"); J("[data-a=psave]"); pg.wait_for_timeout(600)
        ok("Hoy no: molestia en zona de prueba" in pg.inner_text("#view") or primero not in pg.inner_text("#view"), "la molestia recalcula la sesión")
        # alternativas de MoveKit al cambiar un ejercicio
        J("[data-a=swap] >> nth=0"); pg.wait_for_timeout(700)
        ok("Si está ocupado" in pg.inner_text("#sheet"), "alternativas del mismo músculo")
        J("[data-a=sclose]"); pg.wait_for_timeout(500)
        # récords por repeticiones en la ficha
        J("#tabs [data-tab=progreso]"); pg.wait_for_timeout(300)
        ok(not pg.is_visible("#scene"), "la escena solo sale en Hoy")
        if pg.query_selector("[data-a=openex]"):
            J("[data-a=openex] >> nth=0"); pg.wait_for_timeout(400)
            ok("Récords por repeticiones" in pg.inner_text("#view"), "récords por repeticiones")
        # semana de descarga a mano: mitad de series, 10 % menos y sin arrastrar esos pesos después
        # (app.js no expone nada: la prueba se inyecta dentro de su bloque en una página aparte)
        T = """async () => {
          R.cycle = false; const t = today(), nx = addDays(monday(t), 7), aft = addDays(nx, 7), code = Object.keys(R.sessions)[0], ex = R.sessions[code].ex.find(e => e.inc && e.unit !== 's');
          for (const wd of Object.keys(R.byWeekday)) R.byWeekday[wd] = code;
          const nm = 'Prueba descarga'; ex.n = nm; ex.sets = 4; ex.inc = 2.5; ex.lo = 8; ex.hi = 12; mem.meta.delete('deload');
          const add = async (d, kg, reps) => { for (let o = 1; o <= 2; o++) await put('sets', { id: d + nm + o, date: d, ex: nm, order: o, kg, reps, rir: 2 }); };
          await add(addDays(t, -7), 100, 9); const day = d => { ensureSession(d, code); const x = plan(d).items.find(i => i.name === nm); return [x.n, x.p.kg]; };
          const out = { antes: day(nx) }; S.tab = 'semana'; S.wkOff = 0; render();
          document.querySelector('[data-a=deload][data-v=next]').click(); await new Promise(r => setTimeout(r, 300));
          out.txt = document.querySelector('#view').innerText.includes('Descarga programada'); out.hoy = deloadOn(t); out.desc = day(nx);
          await add(nx, 90, 12); out.misma = day(addDays(nx, 5)); out.despues = day(aft);
          document.querySelector('[data-a=deloadoff]').click(); await new Promise(r => setTimeout(r, 300)); out.quitada = day(addDays(nx, 5))[0];
          mem.sets.delete(nx + nm + 1); mem.sets.delete(nx + nm + 2); await add(addDays(t, -7), 100, 9);
          document.querySelector('[data-a=deload]:not([data-v])').click(); await new Promise(r => setTimeout(r, 300)); out.esta = [deloadOn(t), deloadOn(nx), day(t)];
          document.querySelector('[data-a=deloadoff]').click(); await new Promise(r => setTimeout(r, 300)); out.off = deloadOn(t); return out; }"""
        src = open(os.path.join(ROOT, "app.js"), encoding="utf-8").read().rstrip(); assert src.endswith("}")
        cx = b.new_context(service_workers="block"); pd = cx.new_page(); pd.on("pageerror", lambda e: errs.append(str(e)))
        pd.route("**/app.js", lambda q: q.fulfill(content_type="text/javascript; charset=utf-8", body=src[:-1] + "window.__t = " + T + ";\n}"))
        pd.goto(f"http://localhost:{PORT}/index.html"); pd.wait_for_timeout(500); pd.eval_on_selector("[data-a=template]", "e=>e.click()"); pd.wait_for_timeout(800)
        r = pd.evaluate("window.__t()"); cx.close()
        print(r)
        ok(r["antes"] == [4, 100] and r["desc"] == [2, 90] and r["txt"] and not r["hoy"], "descarga programada para la semana que viene")
        ok(r["misma"] == [2, 90] and r["despues"] == [4, 100], "la descarga no arrastra sus pesos")
        ok(r["quitada"] == 4 and r["esta"] == [True, False, [2, 90]] and not r["off"], "descarga esta semana y quitarla")
        ok(not errs, "sin errores de JavaScript " + str(errs[:2]))
        pg.close()

        # seguridad: inyección de HTML y contaminación de prototipo al importar
        t = json.load(open(os.path.join(ROOT, "routine.example.json")))
        X = '<img src=x onerror="window.__x=1">'
        code = next(iter(t["sessions"])); t["sessions"][code]["ex"][0]["n"] = "A " + X
        malo = {"profile": t, "sets": [], "sessions": [], "__proto__": {"polluted": 1}}
        path = os.path.join(ROOT, "tests", "_malo.json"); open(path, "w").write(json.dumps(malo))
        pg = b.new_page(); pg.goto(f"http://localhost:{PORT}/index.html"); pg.wait_for_timeout(400)
        pg.set_input_files("#imp", path); pg.wait_for_timeout(800)
        for tab in ["semana", "progreso", "cuerpo", "hoy"]: J(f"#tabs [data-tab={tab}]"); pg.wait_for_timeout(200)
        J("#tabs [data-tab=cuerpo]"); J("[data-a=routine]"); pg.wait_for_timeout(200); J("[data-a=sesopen]"); pg.wait_for_timeout(200)
        ok(not pg.evaluate("window.__x || document.querySelectorAll('#view img').length"), "HTML inyectado se muestra como texto")
        ok(not pg.evaluate("({}).polluted"), "sin contaminación de prototipo")
        os.remove(path); b.close()
finally:
    srv.terminate()
print("\n" + ("Todo correcto." if not fallos else f"{len(fallos)} fallos."))
sys.exit(1 if fallos else 0)
