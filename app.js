"use strict";
const $ = id => document.getElementById(id);
const 색 = {"부동산": "#1F5F4B", "이슈": "#1F3A5F", "쿠팡": "#B8401C"};
let 열쇠 = null, 자료 = null, 탭 = "전체", 고른 = null;
const 캐시 = new Map();

/* 만들기 도우미 — 글자는 늘 textContent 로 넣는다 */
function el(t, a = {}, ...kids) {
  const e = document.createElement(t);
  for (const [k, v] of Object.entries(a)) {
    if (k === "on") e.addEventListener("click", v);
    else if (k === "class") e.className = v;
    else if (v !== null && v !== undefined && v !== false) e.setAttribute(k, v === true ? "" : v);
  }
  for (const c of kids.flat(3)) if (c !== null && c !== undefined && c !== false) e.append(c);
  return e;
}
function 알림(말) {
  const t = $("toast"); t.textContent = 말; t.classList.add("on");
  clearTimeout(알림.t); 알림.t = setTimeout(() => t.classList.remove("on"), 2200);
}

/* 열쇠 — 꺼낼 수 없는(non-extractable) 형태로만 이 기기에 둔다. 비밀번호는 저장하지 않는다 */
function 저장소(모드, f) {
  return new Promise((ok, no) => {
    const r = indexedDB.open("desk", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("k");
    r.onerror = () => no(r.error);
    r.onsuccess = () => {
      const q = f(r.result.transaction("k", 모드).objectStore("k"));
      q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error);
    };
  });
}
async function 열쇠만들기(비번) {
  const s = await (await fetch("key.json", {cache: "no-store"})).json();
  const 소금 = Uint8Array.from(s.salt.match(/../g), x => parseInt(x, 16));
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(비번), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({name: "PBKDF2", hash: "SHA-256", salt: 소금, iterations: s.iter}, k,
    {name: "AES-GCM", length: 256}, false, ["decrypt"]);
}
async function 풀기(이름, k = 열쇠) {
  const r = await fetch("d/" + 이름, {cache: 이름 === "index" ? "no-store" : "no-cache"});
  if (!r.ok) throw new Error("파일을 받지 못했습니다 (" + r.status + ")");
  const b = new Uint8Array(await r.arrayBuffer());
  const 평 = await crypto.subtle.decrypt(
    {name: "AES-GCM", iv: b.slice(0, 12), additionalData: new TextEncoder().encode(이름)}, k, b.slice(12));
  return JSON.parse(new TextDecoder().decode(평));
}

/* 이 기기에서 누른 '올렸어요' */
const 표시 = {
  읽기: () => { try { return JSON.parse(localStorage.getItem("posted") || "{}"); } catch { return {}; } },
  바꾸기(id) { const m = 표시.읽기(); m[id] ? delete m[id] : m[id] = Date.now(); localStorage.setItem("posted", JSON.stringify(m)); }
};
const 고칠것 = x => x["수정"].length > 0 && !표시.읽기()["fix:" + x.id];
const 상태 = x => x["상태"] !== "올림" && 표시.읽기()[x.id] ? "올림" : x["상태"];

/* 복사 */
async function 글복사(s, 이름) {
  try { await navigator.clipboard.writeText(s); 알림(이름 + " 복사됨"); }
  catch { 옛복사(el("pre", {}, s), 이름); }
}
function 옛복사(node, 이름) {
  node.style.cssText = "position:fixed;left:-9999px;top:0;background:#fff"; document.body.append(node);
  const r = document.createRange(); r.selectNodeContents(node);
  const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  const ok = document.execCommand("copy"); s.removeAllRanges(); node.remove();
  알림(ok ? 이름 + " 복사됨" : "복사가 막혔습니다. 본문을 길게 눌러 직접 복사하세요");
}
async function 서식복사(html) {
  const d = el("div"); d.innerHTML = html;
  try {
    await navigator.clipboard.write([new ClipboardItem({
      "text/html": new Blob([html], {type: "text/html"}),
      "text/plain": new Blob([d.innerText || d.textContent], {type: "text/plain"})})]);
    알림("본문 복사됨");
  } catch { 옛복사(d, "본문"); }
}
async function 그림복사(g) {
  알림("이미지 복사 중");
  try {
    const png = (async () => {
      const im = new Image(); im.src = g.src; await im.decode();
      const c = el("canvas"); c.width = im.naturalWidth; c.height = im.naturalHeight;
      c.getContext("2d").drawImage(im, 0, 0);
      return new Promise(ok => c.toBlob(ok, "image/png"));
    })();
    await navigator.clipboard.write([new ClipboardItem({"image/png": png})]);
    알림("이미지 복사됨. 글쓰기 화면에 붙여넣으세요");
  } catch { 알림("이 브라우저는 이미지 복사가 안 됩니다. 저장을 누르세요"); }
}
function 그림저장(g) { const a = el("a", {href: g.src, download: g["이름"]}); document.body.append(a); a.click(); a.remove(); }
const 그림단추 = g => el("div", {}, el("button", {type: "button", class: "line", on: () => 그림복사(g)}, "이미지 복사"),
  el("button", {type: "button", class: "line", on: () => 그림저장(g)}, "저장"), el("span", {}, g["이름"]));

/* 목록 */
function 목록그리기() {
  $("tabs").replaceChildren(...["전체", ...Object.keys(자료["프로젝트"])].map(n =>
    el("button", {type: "button", "aria-pressed": String(n === 탭), on: () => { 탭 = n; 목록그리기(); }}, n)));
  $("made").textContent = 자료["만든때"] + " 기준";
  const 글 = 자료["글"].filter(x => 탭 === "전체" || x["프로젝트"] === 탭), L = $("list"); L.replaceChildren();

  for (const [n, p] of Object.entries(자료["프로젝트"])) {
    if (탭 !== "전체" && 탭 !== n) continue;
    const 실 = p["실행"] || {};
    L.append(el("div", {class: "proj", style: `--p:${색[n]}`}, el("h2", {}, n),
      el("ol", {class: "flow"}, p["흐름"].map(([k, v]) => el("li", {}, el("b", {}, String(v)), k))),
      실["끝"] ? el("p", {class: "note"}, `마지막 자동 실행 ${실["끝"]}` + (실["실패"]?.length ? ` · 실패 ${실["실패"].length}건` : " · 정상")) : null,
      (실["실패"] || []).map(f => el("p", {class: "note"}, "실패: " + f)),
      p["안내"] && 탭 !== "전체" ? el("p", {class: "note"}, p["안내"]) : null));
  }
  const 묶음 = [["네이버에 올릴 글", x => 상태(x) === "올릴것"],
    ["올린 글 중 고칠 것", x => 상태(x) === "올림" && 고칠것(x)],
    ["확인이 필요한 글", x => 상태(x) === "보류"],
    ["올린 글", x => 상태(x) === "올림" && !고칠것(x)],
    ["접수가 끝난 글 (네이버에 안 올림)", x => 상태(x) === "마감"]];
  for (const [제목, f] of 묶음) {
    const xs = 글.filter(f);
    if (!xs.length && 제목 !== "네이버에 올릴 글") continue;
    L.append(el("div", {class: "group"}, el("h2", {}, `${제목} ${xs.length}`),
      xs.length ? el("ul", {}, xs.map(x => el("li", {style: `--p:${색[x["프로젝트"]]}`},
        el("button", {type: "button", class: "row", "aria-current": String(고른 === x.id), on: () => 열기(x)},
          x["이름"], el("small", {}, 탭 === "전체" ? el("span", {class: "tag"}, x["프로젝트"] + " ") : null,
            x["요약"].filter(Boolean).join(" · "))))))
        : el("p", {class: "note"}, "지금 올릴 글이 없습니다. 새 글이 만들어지면 여기에 나옵니다.")));
  }
  for (const [n, p] of Object.entries(자료["프로젝트"])) {
    if ((탭 !== "전체" && 탭 !== n) || !p["작업"].length) continue;
    L.append(el("div", {class: "group"}, el("h2", {}, `${n} 준비 중 ${p["작업"].length}`),
      el("ul", {}, p["작업"].map(w => el("li", {class: "work"}, el("span", {}, w["이름"]), el("small", {}, w["단계"]))))));
  }
}

/* 글 */
async function 열기(x) {
  고른 = x.id; 목록그리기(); document.body.classList.add("reading"); scrollTo(0, 0);
  const P = $("post"); P.style.setProperty("--p", 색[x["프로젝트"]]); P.replaceChildren(el("p", {class: "empty"}, "여는 중"));
  let c;
  try { c = 캐시.get(x.id) || await 풀기(x["파일"]); 캐시.set(x.id, c); }
  catch (e) { P.replaceChildren(el("p", {class: "box"}, "글을 열지 못했습니다. 화면을 새로고침해 주세요. " + e.message)); return; }
  if (고른 !== x.id) return;
  const 올림 = 상태(x) === "올림";
  P.replaceChildren(...[
    el("button", {type: "button", class: "quiet", id: "back", on: () => document.body.classList.remove("reading")}, "← 목록"),
    el("div", {class: "head"}, el("h2", {}, x["제목"]), el("p", {}, [x["프로젝트"], ...x["요약"].filter(Boolean)].join(" · ")),
      el("p", {}, x["주소"] && /^https:/.test(x["주소"]) ? el("a", {href: x["주소"], target: "_blank", rel: "noopener"}, "네이버 글 보기") : null, " ",
        x["웹"] ? el("a", {href: x["웹"], target: "_blank", rel: "noopener"}, "사이트 글 보기") : null)),
    x["주의"].length ? el("div", {class: "box"}, el("strong", {}, "올리기 전에 확인하세요"), el("ul", {}, x["주의"].map(w => el("li", {}, w)))) : null,
    x["수정"].length ? el("div", {class: "box"}, el("strong", {}, "네이버에 올라간 글에서 이 부분을 고쳐 주세요"),
      el("div", {class: "fixes"}, x["수정"].map(f => el("div", {}, el("del", {}, f["옛"]), el("ins", {}, f["새"]),
        f["말"] ? null : el("button", {type: "button", class: "line", on: () => 글복사(f["새"], "고칠 문장")}, "바꿀 문장 복사")))),
      el("button", {type: "button", on: () => { 표시.바꾸기("fix:" + x.id); 열기(x); }}, 고칠것(x) ? "다 고쳤어요" : "고침 표시 취소")) : null,
    el("div", {class: "steps"},
      el("button", {type: "button", on: () => 글복사(x["제목"], "제목")}, "1 제목 복사"),
      el("button", {type: "button", on: () => 서식복사(c["본문"])}, "2 본문 복사"),
      el("button", {type: "button", on: () => 글복사(c["태그"], "태그")}, "3 태그 복사"),
      x["상태"] === "올림" ? null : el("button", {type: "button", class: "line", on: () => { 표시.바꾸기(x.id); 열기(x); }}, 올림 ? "올림 표시 취소" : "4 올렸어요")),
    el("p", {class: "tags"}, c["태그"]),
    미리보기(c),
    c["스레드"].length ? el("section", {class: "part"}, el("h3", {}, "스레드"), c["스레드"].map(s => el("div", {class: "thread"},
      el("strong", {}, s["제목"]), el("pre", {}, s["글"]), el("button", {type: "button", on: () => 글복사(s["글"], "스레드 글")}, "글 복사"),
      s["그림"].length ? el("div", {class: "pics"}, s["그림"].map(g => el("figure", {style: "margin:14px 0 0"}, el("img", {src: g.src, alt: g["이름"]}), 그림단추(g)))) : null,
      s["답글"] ? [el("pre", {}, s["답글"]), el("button", {type: "button", class: "line", on: () => 글복사(s["답글"], "답글")}, "답글 복사")] : null))) : null].filter(Boolean));
  P.focus({preventScroll: true});
}
/* 이미지 자리(빨간 줄)를 실제 그림과 단추로 바꿔 보여준다. 복사되는 본문은 원본 그대로다 */
function 미리보기(c) {
  const d = el("div", {class: "sheet"}); d.innerHTML = c["본문"];
  const 남은 = new Set(c["그림"]);
  for (const p of d.querySelectorAll("p")) {
    const t = p.textContent; if (!/📷|▣/.test(t)) continue;
    const g = c["그림"].find(g => 남은.has(g) && t.includes(g["이름"].replace(/\.\w+$/, "") + "."));
    if (g) { 남은.delete(g); p.replaceWith(el("figure", {class: "slot"}, el("img", {src: g.src, alt: g["이름"]}), 그림단추(g))); }
  }
  const out = el("div", {}, d);
  if (남은.size) out.append(el("section", {class: "part"}, el("h3", {}, "그 밖의 이미지"),
    el("div", {class: "pics"}, [...남은].map(g => el("figure", {style: "margin:0"}, el("img", {src: g.src, alt: g["이름"]}), 그림단추(g))))));
  return out;
}

/* 시작 */
async function 들어가기() {
  자료 = await 풀기("index");
  $("lock").hidden = true; $("app").hidden = false; 목록그리기();
  $("post").replaceChildren(el("p", {class: "empty"}, "왼쪽에서 글을 고르면 복사할 내용이 나옵니다."));
}
$("unlock").addEventListener("submit", async e => {
  e.preventDefault(); const b = e.target.querySelector("button"); b.disabled = true; $("lockmsg").textContent = "여는 중";
  try {
    const k = await 열쇠만들기($("pw").value.trim());
    await 풀기("index", k); 열쇠 = k;
    if ($("keep").checked) await 저장소("readwrite", s => s.put(k, "key")).catch(() => {});
    $("pw").value = ""; $("lockmsg").textContent = ""; await 들어가기();
  } catch (x) {
    $("lockmsg").textContent = x.name === "OperationError" ? "비밀번호가 맞지 않습니다." : "열지 못했습니다. 인터넷 연결을 확인하고 다시 시도하세요.";
  } finally { b.disabled = false; }
});
$("logout").addEventListener("click", async () => { await 저장소("readwrite", s => s.delete("key")).catch(() => {}); location.reload(); });
(async () => {
  열쇠 = await 저장소("readonly", s => s.get("key")).catch(() => null);
  if (열쇠) { try { await 들어가기(); return; } catch { 열쇠 = null; } }
  $("lock").hidden = false; $("pw").focus();
})();
