const $ = (id) => document.getElementById(id),
  esc = (v) =>
    String(v)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
const query = new URLSearchParams(location.search),
  paired = query.has("review");
let n = Number(query.get("episode") === "1"),
  s = {},
  busy = false,
  selected = null,
  tab = paired ? "night" : "edit",
  playing = "";
const btn = (op, label, extra = "") =>
  `<button data-op="${op}" ${extra}>${esc(label)}</button>`;
const field = (id, label, value) =>
  `<label>${label}<input id="${id}" value="${esc(value)}"></label>`;
const time = (f) =>
  Math.floor(f / 1800) +
  ":" +
  String(Math.floor(f / 30) % 60).padStart(2, "0") +
  "." +
  String(f % 30).padStart(2, "0");
const url = (file) => `/${n}/${file}?v=${s.version}`;
function selectTab(t) {
  tab = t;
  for (const b of document.querySelectorAll("[data-tab]")) {
    $(b.dataset.tab).hidden = t !== b.dataset.tab;
    b.classList.toggle("active", t === b.dataset.tab);
    b.hidden = paired && b.dataset.tab !== "night";
  }
}
function play(file) {
  playing = file;
  $("player").src = url(file);
  $("playing").textContent = file;
}
function seek(f) {
  if (!s.artifacts["final.mp4"])
    throw Error("Render a final package to seek in the cut.");
  if (playing !== "final.mp4") play("final.mp4");
  $("player").currentTime = f / 30;
}
function timeline() {
  const c = s.cut;
  $("edit").innerHTML =
    `<h2>Sequence · ${time(c.ranges.reduce((t, [a, b]) => t + b - a, 0))}</h2>
 <div class="line">${btn("transcribe", "Transcribe locally")}${btn("draft", "Draft from speech + events")}${btn("undo", "↶ Undo")}${btn("redo", "↷ Redo")}</div>
 <p>Source frames · 30 fps · end excluded · ${s.frames} total. Save trims before preview.</p>
 <div id="rows"></div><div class="line">${btn("add", "+ Range")}${btn("timeline", "Save timeline")}</div>
 <h3>Transcript</h3><p>A · mint　 B · lilac　 Underline · check privacy</p>
 <div id="words">${s.words.map((w, i) => `<span role="button" tabindex="0" class="word ${w.speaker} ${s.flags.includes(w.at) ? "flag" : ""}" data-word="${i}" title="${w.speaker} · ${time(w.at)}">${esc(w.text)}</span>`).join(" ") || "No kept words. Transcribe, then draft or edit the current cut."}</div>
 <p id="selection">Select a word to edit.</p><div class="line">${btn("delete", "Delete word")}${btn("move", "Move before…")}${btn("chapter", "Chapter on word")}</div>
 <h3>Chapters</h3>${s.chapters.map((m) => btn("marker", time(m.at) + " " + m.text, 'data-a="' + m.a + '"')).join(" ")}
 ${btn("manual", "+ At source frame")}<p class="warn">${s.issues.filter((x) => /chapter|00:00/i.test(x)).join(" ")}</p>
 <h3>Highlights</h3>${s.highlights.map((e) => btn("seek", time(e.at) + " " + e.kind, 'data-at="' + e.at + '"')).join(" ") || "No events in cut."}`;
  c.ranges.forEach(row);
}
function row([a, b], i) {
  $("rows").insertAdjacentHTML(
    "beforeend",
    `<div class="row"><span>${i + 1}</span><input aria-label="Start" type="number" value="${a}"><input aria-label="End" type="number" value="${b}">${btn("range", "▶")}${btn("up", "↑")}${btn("remove", "×")}</div>`,
  );
}
function packageForm() {
  const c = s.cut;
  $("publish").innerHTML =
    `<h2>Publishing draft</h2>${c.titles.map((x, i) => btn("title", x, 'data-i="' + i + '"')).join(" ")}
 ${field("title", "Title", c.title)}<label>Description<textarea id="description" rows="4">${esc(c.description)}</textarea></label>
 <h3>Credits</h3><p>${s.credits.map(esc).join("<br>")}</p>${field("music", "Music track and licence", c.music)}
 <h3>Derivatives</h3><p>Edit or remove candidates before saving. All frames here use the cut. Render again after saving.</p>
 ${field("shorts", "Shorts · up to three [start,end] pairs", JSON.stringify(c.shorts))}
 ${field("thumbs", "Approved frames · full, left, right layouts", JSON.stringify(c.thumbs))}
 ${btn("frame", "Approve current final frame")}
 <label>Other public assets · one absolute file path per line<textarea id="assets">${esc(c.assets.join("\n"))}</textarea></label>
 <p>${s.flags.length} possible privacy flags. Check all picture, speech, captions, credits and assets manually.</p>
 <label><input type="checkbox" id="kids" ${c.kids ? "checked" : ""}> Made for kids</label>
 <label><input type="checkbox" id="privacy" ${c.privacy ? "checked" : ""}> Privacy checked</label>
 ${btn("package", "Save package", 'class="primary"')}`;
}
function night() {
  const c = s.cut;
  $("night").innerHTML = `<h2>${esc(c.title)}</h2><p>${esc(c.description)}</p>
 ${s.chapters.map((m) => btn("seek", time(m.at) + " " + m.text, 'data-at="' + m.at + '"')).join(" ")}
 <p>Music · ${esc(c.music)}<br>${s.credits.map(esc).join("<br>")}<br>${c.assets.map(esc).join("<br>")}</p>
 <h3>Joint review</h3><p>${s.issues.join(" ") || "Checklist complete. Review every file before keeping."}</p>
 <p>${s.notes.map(esc).join("<br>")}</p>
 ${
   s.published
     ? `Published ${s.published} · ${s.done ? "Done" : btn("done", "Mark done")}<p class="warn">${s.overdue ? "OVERDUE · " : ""}Retention due ${s.due}</p>${s.deleted ? "Derived data deleted" : btn("purge", "Delete derived data")}`
     : `
 <div class="line">${btn("keep", "Keep · Co-designer", 'data-role="Co-designer"')}${btn("change", "Change")}${btn("veto", "Cut · permanent veto", 'class="danger"')}</div>
 <p>Cut removes the selected final frame interval permanently. History resets.</p>
 ${paired ? "" : btn("keep", "Approve · Jason", 'data-role="Jason"')}
 <p>${n === 0 && !s.episode1Approved ? "Hold until Episode 1 is filmed and approved. " : ""}Upload manually only after both approvals. No upload occurs here.</p>
 ${paired ? "" : btn("check", "Check release eligibility") + " " + btn("publish", "Record manual publication")}`
 }`;
}
async function refresh() {
  const state = await (await fetch("/" + n + "/state")).json();
  s = state;
  selected = null;
  $("episode").value = n;
  $("pair").href = "/?review&episode=" + n;
  $("welcome").hidden = !!s.cut || paired;
  $("desk").hidden = !s.cut;
  if (!s.cut) {
    if (paired) $("error").textContent = "Awaiting import";
    return;
  }
  $("label").textContent = "EP 0" + n + "　/　" + s.revision.slice(0, 8);
  $("codec").textContent = s.hardware ? "VideoToolbox" : "CPU preview";
  $("transport").hidden = paired || s.published;
  const files = Object.keys(s.artifacts).filter(
    (k) => k.includes(".") && !(s.deleted && k === "captions.srt"),
  );
  $("files").innerHTML = files
    .map((k) =>
      k.endsWith(".mp4")
        ? btn("play", k, 'data-file="' + k + '"')
        : k.endsWith(".jpg")
          ? `<img src="${url(k)}" alt="${k}">`
          : `<a href="${url(k)}" download>${k}</a>`,
    )
    .join(" ");
  if (files.length) play("final.mp4");
  else {
    playing = "";
    $("player").removeAttribute("src");
    $("player").load();
    $("playing").textContent = "Preview or render to watch.";
  }
  $("review").innerHTML =
    `<small>KEPT BY　${esc(Object.keys(s.reviews).join(" + ") || "—")}</small><p>${esc(s.library)}</p>`;
  timeline();
  packageForm();
  night();
  selectTab(s.published ? "night" : tab);
}
async function send(op, data = {}) {
  busy = true;
  try {
    const response = await fetch("/" + n, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        op,
        revision: s.revision,
        version: s.version,
        ...data,
      }),
    });
    const result = await response.json();
    if (result.error) {
      if (op === "render") await refresh();
      throw Error(result.error);
    }
    if (op === "check")
      alert(
        "This revision passed both reviews and the release checklist. Upload remains manual.",
      );
    else if (op === "preview") play("preview.mp4");
    else await refresh();
  } finally {
    busy = false;
  }
}
$("episode").onchange = () =>
  (location.search =
    "?episode=" + $("episode").value + (paired ? "&review" : ""));
$("import").dataset.op = "import";
document.onkeydown = (e) => {
  if (e.key === "Enter" && e.target.dataset.word) e.target.click();
};
document.onclick = async (e) => {
  if (busy) return;
  const t = e.target,
    d = t.dataset,
    op = d.op;
  $("error").textContent = "";
  try {
    if (d.tab) return selectTab(d.tab);
    if (d.word !== undefined) {
      if (selected?.moving)
        return await send("move", { ...selected, before: s.words[d.word].a });
      selected = s.words[d.word];
      document.querySelector(".selected")?.classList.remove("selected");
      t.classList.add("selected");
      $("selection").textContent = selected.text + " · " + time(selected.at);
      if (s.artifacts["final.mp4"]) seek(selected.at);
      return;
    }
    if (!op) return;
    const r = t.closest(".row");
    switch (op) {
      case "import":
        return await send(op, { path: $("path").value });
      case "range":
        return await send("preview", {
          index: Number(r.firstChild.textContent) - 1,
        });
      case "up":
        if (r.previousElementSibling)
          r.parentNode.insertBefore(r, r.previousElementSibling);
        return;
      case "remove":
        return r.remove();
      case "add":
        return row([0, s.frames], $("rows").children.length);
      case "timeline":
        return await send(op, {
          ranges: [...document.querySelectorAll(".row")].map((x) =>
            [...x.querySelectorAll("input")].map((i) => i.valueAsNumber),
          ),
        });
      case "move":
      case "delete":
      case "chapter":
        if (!selected) throw Error("Select a word first");
        if (op === "move") {
          selected.moving = true;
          $("selection").textContent = "Choose destination word";
          return;
        }
        if (op === "delete")
          return await send(op, { a: selected.a, b: selected.b });
      case "manual":
      case "marker": {
        const a =
          op === "chapter"
            ? selected.a
            : op === "marker"
              ? +d.a
              : Number(prompt("Source frame"));
        const text = prompt(
          "Chapter name (empty removes)",
          s.cut.markers[a] || "",
        );
        if (text !== null) await send("chapter", { a, text });
        return;
      }
      case "title":
        $("title").value = s.cut.titles[d.i];
        return;
      case "frame":
        if (playing !== "final.mp4") throw Error("Select final.mp4 first");
        $("thumbs").value = JSON.stringify([
          ...JSON.parse($("thumbs").value),
          Math.floor($("player").currentTime * 30),
        ]);
        return;
      case "package":
        return await send(op, {
          title: $("title").value,
          description: $("description").value,
          music: $("music").value,
          kids: $("kids").checked,
          privacy: $("privacy").checked,
          assets: $("assets").value.split("\n").filter(Boolean),
          thumbs: JSON.parse($("thumbs").value),
          shorts: JSON.parse($("shorts").value),
        });
      case "seek":
        return seek(+d.at);
      case "play":
        return play(d.file);
      case "keep":
        return await send(op, { role: d.role });
      case "change": {
        const note = prompt("What should change?");
        if (note) await send(op, { note });
        return;
      }
      case "veto": {
        if (playing !== "final.mp4" && s.artifacts["final.mp4"]) {
          play("final.mp4");
          throw Error("Select the interval in the final cut.");
        }
        const frames = prompt(
          "Final cut start,end frames to remove forever",
          String(Math.floor($("player").currentTime * 30)) + ",",
        );
        if (
          frames &&
          confirm("Permanently remove these frames and clear history?")
        )
          await send(op, { interval: frames.split(",").map(Number) });
        return;
      }
      case "purge":
      case "publish":
        if (!confirm(t.textContent + "?")) return;
      default:
        await send(op);
    }
  } catch (err) {
    $("error").textContent = err.message;
  }
};
new EventSource("/events").onmessage = (e) => {
  const data = JSON.parse(e.data);
  $("status").textContent = data[0];
  if (!busy && data[n + 1] && data[n + 1] !== s.version) refresh();
};
refresh();
