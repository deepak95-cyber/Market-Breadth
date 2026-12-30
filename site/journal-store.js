/* Where the journal lives. Trades are kept in a PRIVATE GitHub repository chosen by the owner and
   copied to this browser. Nothing here is part of the public site, and the access key is only ever
   sent to api.github.com. */
const Store = (() => {
  const P = "bj.", FILE = "journal.json";
  let box = null;                                   // localStorage, or sessionStorage on a shared computer
  try { box = sessionStorage.getItem(P + "conf") || sessionStorage.getItem(P + "data") ? sessionStorage : localStorage; } catch {}
  const read = k => { try { return JSON.parse(box.getItem(P + k)); } catch { return null; } };
  const write = (k, v) => { try { v == null ? box.removeItem(P + k) : box.setItem(P + k, JSON.stringify(v)); return true; } catch { return false; } };
  const S = { data: read("data"), base: read("base"), conf: read("conf"), sha: read("sha"), dirty: !!read("dirty"), saved: read("saved"), state: "ok", error: "", onchange() {} };
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), copy = x => JSON.parse(JSON.stringify(x));
  const keep = () => { let ok = true; for (const k of ["data", "base", "conf", "sha", "dirty", "saved"]) ok = write(k, S[k]) && ok; if (!ok && !S.conf) S.error = "This browser would not save the journal. Download a backup."; };

  const enc = s => { const b = new TextEncoder().encode(s); let o = ""; for (let i = 0; i < b.length; i += 32768) o += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(o); };
  const dec = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, "")), c => c.charCodeAt(0)));
  const WHY = { 401: "GitHub rejected the access key. It may have expired. Create a new key and connect again.", 403: "The key is not allowed to do this. It needs Contents set to Read and write for the journal repository.", 404: "Repository not found. Check its name, and that the key covers this repository." };

  async function gh(conf, path, opt = {}) {
    let r;
    try {
      r = await fetch(`https://api.github.com/repos/${encodeURIComponent(conf.owner)}/${encodeURIComponent(conf.repo)}${path}`, { cache: "no-store", ...opt,
        headers: { Accept: opt.raw ? "application/vnd.github.raw+json" : "application/vnd.github+json", Authorization: "Bearer " + conf.key, "X-GitHub-Api-Version": "2022-11-28" } });
    } catch { throw Object.assign(new Error("Could not reach GitHub. Check the internet connection."), { status: 0 }); }
    if (!r.ok) throw Object.assign(new Error(WHY[r.status] || `GitHub answered with error ${r.status}. Try again in a minute.`), { status: r.status });
    return opt.raw ? r.blob() : r.json();
  }
  async function fetchFile(conf) {
    try { const f = await gh(conf, "/contents/" + FILE); return { sha: f.sha, data: JSON.parse(dec(f.content)) }; }
    catch (e) { if (e.status === 404) return { sha: null, data: null }; if (e instanceof SyntaxError) throw new Error("journal.json in the repository is damaged. Restore an earlier version from its history on GitHub."); throw e; }
  }
  const put = (conf, path, content, sha, message) => gh(conf, "/contents/" + path, { method: "PUT", body: JSON.stringify({ message, content, ...(sha ? { sha } : {}) }) });

  // Two devices may both have changed the journal. Trades are merged one by one; my change wins only where I made one.
  function merge(base, mine, theirs) {
    const out = {}, b = base || {};
    for (const k of new Set([...Object.keys(theirs), ...Object.keys(mine)])) if (k !== "trades") out[k] = same(mine[k], b[k]) ? theirs[k] : mine[k];
    const m = l => new Map((l || []).map(t => [t.id, t])), B = m(b.trades), M = m(mine.trades), T = m(theirs.trades);
    out.trades = [...new Set([...T.keys(), ...M.keys()])].map(id => {
      const x = B.get(id), y = M.get(id), z = T.get(id);
      return same(y, x) ? z : (same(z, x) ? y : y || z);
    }).filter(Boolean);
    return out;
  }
  async function pull() {
    const f = await fetchFile(S.conf);
    if (f.data) { S.data = S.dirty && S.data ? merge(S.base, S.data, f.data) : f.data; S.base = copy(f.data); }
    S.sha = f.sha; S.dirty = !same(S.data, S.base); keep();
  }

  let busy = false, again = null;
  async function push(message) {
    if (!S.conf) { S.dirty = false; S.saved = Date.now(); keep(); S.onchange(); return; }
    if (busy) { again = message; return; }
    busy = true; S.state = "wait"; S.error = ""; S.onchange("status");
    try {
      for (let i = 0; ; i++) {
        const sent = copy(S.data);
        try {
          const r = await put(S.conf, FILE, enc(JSON.stringify(sent, null, 1) + "\n"), S.sha, message);
          S.sha = r.content.sha; S.base = sent; S.dirty = !same(S.data, sent); S.saved = Date.now(); break;
        } catch (e) { if ((e.status === 409 || e.status === 422) && i < 3) { S.dirty = true; await pull(); continue; } throw e; }
      }
      S.state = "ok";
    } catch (e) { S.state = "bad"; S.error = e.message; S.dirty = true; }
    busy = false; keep(); S.onchange();
    if (again && S.state === "ok") { const m = again; again = null; if (S.dirty) return push(m); }
    again = null;
  }

  return Object.assign(S, {
    copy,
    change(fn, message) { fn(S.data); S.dirty = true; keep(); S.onchange(); return push(message); },
    replace(data, message) { S.data = data; S.dirty = true; keep(); S.onchange(); return push(message); },
    retry() { return S.dirty ? push("Update journal") : S.refresh(); },
    async refresh() {
      if (!S.conf || busy) return; busy = true;
      try { const was = JSON.stringify(S.data); await pull(); S.state = "ok"; S.error = ""; busy = false; S.onchange(JSON.stringify(S.data) === was ? "status" : undefined); if (S.dirty) push("Update journal"); }
      catch (e) { S.state = "bad"; S.error = e.message; busy = false; S.onchange("status"); }
    },
    async connect(conf, remember, ask) {
      const repo = await gh(conf, "");
      if (!repo.private) throw new Error("This repository is public, so anyone could read your trades. Make it private on GitHub (Settings, Danger zone), then connect.");
      const f = await fetchFile(conf), mine = S.data;
      if (f.data && mine && mine.trades.length && !same(mine, f.data) && !ask(f.data.trades.length, mine.trades.length)) return false;
      const data = f.data || mine;
      if (!f.data && mine) { const r = await put(conf, FILE, enc(JSON.stringify(mine, null, 1) + "\n"), null, "Start journal"); f.sha = r.content.sha; }
      S.clear(); try { box = remember ? localStorage : sessionStorage; } catch {}
      Object.assign(S, { conf, data, base: data && copy(data), sha: f.sha, dirty: false, saved: Date.now(), state: "ok", error: "" });
      keep(); S.onchange(); return true;
    },
    clear() {
      for (const s of ["localStorage", "sessionStorage"]) try { for (const k of Object.keys(window[s])) if (k.startsWith(P)) window[s].removeItem(k); } catch {}
      Object.assign(S, { data: null, base: null, conf: null, sha: null, dirty: false, saved: null, state: "ok", error: "" });
    },
    async addShot(id, blob) {
      const b = new Uint8Array(await blob.arrayBuffer()); let o = ""; for (let i = 0; i < b.length; i += 32768) o += String.fromCharCode(...b.subarray(i, i + 32768));
      const path = `charts/${id}-${Date.now().toString(36)}.jpg`; await put(S.conf, path, btoa(o), null, "Add chart"); return path;
    },
    shot: path => gh(S.conf, "/contents/" + path, { raw: true }),
    memo: (k, v) => v === undefined ? read(k) : write(k, v),
  });
})();
