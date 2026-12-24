// Copy only the dependencies needed by Motion's local service. Never update the supplier's directory.
export const motionFiles = [
  "themes.py",
  "director.py",
  "stage.py",
  "render.py",
  "server.py",
  "requirements.txt",
  "self_check.py",
  "index.html",
  "K02-Gallery.html",
  "weekly.json",
  "focus.json",
  "porcelain.json",
  "signal.json",
  "cosmos.json",
  "choreography.py",
  "choreography01.py",
  "kinetic.py",
  "kinetic01.py",
  "studio.glsl",
  "forms.py",
  "movement.py",
  "lettering.py",
  "text_layout.py",
  "font_utils.py",
  "editorial_motion.py",
  "qa_check.py",
  "audio_track.py",
  "score-porcelain.m4a",
  "score-signal.m4a",
  "score-cosmos.m4a",
];

export function localCopy(name, bytes) {
  if (
    ![
      "server.py",
      "audio_track.py",
      "director.py",
      "lettering.py",
      "editorial_motion.py",
      "text_layout.py",
      "render.py",
    ].includes(name)
  )
    return bytes;
  let source = bytes.toString("utf8").replaceAll("\r\n", "\n");
  function replace(pattern, value) {
    const next = source.replace(pattern, value);
    if (next === source) throw Error("引擎结构变化，请重新核对 0.7 的 " + name);
    source = next;
  }
  if (name === "server.py" && !source.includes("'version': '0.7'"))
    throw Error("目录不属于拾句 Motion 0.7。");
  if (name === "editorial_motion.py") {
    // Leave the paper seal clear. Full provenance stays in the plan and the publication sheet.
    replace(
      "        self.shots = plan['shots']",
      [
        "        self.shots = []",
        "        for shot in plan['shots']:",
        "            attr = shot.get('attribution') or ''",
        "            def fits(line):",
        "                return vfont('sans', 30, 400).getlength(line) + 3 * len(line) <= 748",
        "            if attr and not fits(attr):",
        "                label = '讲师原话' if shot.get('text_kind') == 'QUOTE' or shot.get('role') == 'quote' else '出处'",
        "                compact = label + ' · ' + ' / '.join(shot.get('sourceIds', []))",
        "                short = compact if shot.get('sourceIds') and fits(compact) else label + ' · 详见发布单'",
        "                shot = dict(shot, attribution=short)",
        "            self.shots.append(shot)",
      ].join("\n"),
    );
    // Fit the whole headline before animating it. Cropping to three rows dropped the last clause.
    replace(
      "if len(rows) * sz * gap <= max_h",
      "if (not prefer_clause or len(rows) <= 3) and len(rows) * sz * gap <= max_h",
    );
    replace(
      "enumerate(rows[:3]):\n                anim_weight_kern(im, 84, 700",
      "enumerate(rows):\n                anim_weight_kern(im, 84, 700",
    );
    replace("ny = 700 + min(3, len(rows))", "ny = 700 + len(rows)");
    // Keep punctuation-aware vertical columns when they fit. Rebalance long words and excess columns.
    replace(
      "    return cols if cols else [clean[:max_chars]]",
      [
        "    limit = {8: 4, 11: 4, 12: 5}.get(max_chars, 4)",
        "    compact = ''.join(clean.split())",
        "    if len(cols) > limit or ''.join(''.join(cols).split()) != compact:",
        "        step = (len(compact) + limit - 1) // limit",
        "        cols = [compact[i:i + step] for i in range(0, len(compact), step)]",
        "    return cols",
      ].join("\n"),
    );
    replace(
      "xs = [sx + 680 - ci * 168 for ci in range(min(3, len(cols)))]",
      "xs = [sx + (820 if len(cols) == 4 else 680) - ci * 156 for ci in range(len(cols))]",
    );
    replace("enumerate(cols[:3]):", "enumerate(cols):");
    replace("(prog - ci * 0.14) / 0.62", "(prog - ci * 0.075) / 0.55");
    replace(
      "    if m == 'compare':\n        return 'compare'",
      [
        "    if m in ('compare', 'focus') and len(shot['text']) > 12:",
        "        return 'statement'",
        "    if m == 'compare':",
        "        return 'compare'",
      ].join("\n"),
    );
    replace(
      "            lead, core, _ = extract_focus_split(text, kw)",
      "            lead, core = text[:-4], text[-4:]",
    );
    replace(
      ".replace('·', '').strip()[:14]",
      [
        ".replace('·', '').strip()",
        "            if len(attr) > 14:",
        "                label = '讲师原话' if s.get('text_kind') == 'QUOTE' or s.get('role') == 'quote' else '出处'",
        "                ref = ' '.join(s.get('sourceIds', []))",
        "                attr = label + ' ' + (ref if len(ref) <= 9 else '详见发布单')",
      ].join("\n"),
    );
  }
  if (name === "text_layout.py") {
    // Keep short Latin words, dates and source IDs intact in both wrapping paths.
    replace(
      "            lw, rw = fnt.getlength(l), fnt.getlength(r)",
      "            if re.fullmatch('[A-Za-z0-9_.-]{2}', l[-1] + r[0]): continue\n            lw, rw = fnt.getlength(l), fnt.getlength(r)",
    );
    replace(
      "    for ch in text:\n        if rows[-1]",
      [
        "    tokens = re.findall(r'[A-Za-z0-9]+(?:[-_.][A-Za-z0-9]+)*|.', text, re.S)",
        "    pieces = (part for t in tokens for part in ([t] if len(t) == 1 or fnt.getlength(t) <= max_width else t))",
        "    for ch in pieces:",
        "        if rows[-1]",
      ].join("\n"),
    );
    replace(
      "        best = wrap_balanced(pair, fnt, max_width)",
      "        best = wrap_balanced(pair, fnt, max_width) if len(pair) < len(text) else []",
    );
  }
  if (name === "lettering.py")
    replace(
      "if look==0 and len(rows)==1:",
      "if look==0 and len(rows)==1 and not info:",
    );
  if (name === "director.py") {
    replace(
      /        req_id = data\.get\('selected_script_id'\)[\s\S]+?        merged = dict\(chosen\)/,
      [
        "        req_id = data.get('selected_script_id', data.get('script_id'))",
        "        if not isinstance(req_id, str) or not req_id.strip():",
        "            raise ValueError('请指定稿件编号')",
        "        matches = [s for s in data['scripts'] if isinstance(s, dict) and s.get('script_id') == req_id]",
        "        if len(matches) != 1 or data.get('script_id', req_id) != req_id:",
        "            raise ValueError('稿件编号缺失或重复')",
        "        chosen = matches[0]",
        "        if 'version' in data and 'version' in chosen and data['version'] != chosen['version']:",
        "            raise ValueError('稿件版本不符')",
        "        merged = dict(chosen)",
      ].join("\n"),
    );
  }
  // Use only the supplied M4A masters. No synthesized sound, voice services or silent audio tracks.
  if (name === "audio_track.py") {
    replace(
      /import subprocess[\s\S]+?def soundtrack\(plan\):/,
      "\n\ndef soundtrack(plan):",
    );
    replace(
      /def _decode_score_to_wav[\s\S]+$/,
      [
        "def prepare_final_audio(plan, out_dir, include_bgm=True, voice_wav=None):",
        "    if voice_wav is not None: raise ValueError('配音未启用')",
        "    return (soundtrack(plan) if include_bgm else ['-an']), []",
        "",
      ].join("\n"),
    );
  }
  if (name === "render.py") {
    replace(
      /    if want_voice:\n[\s\S]+?    dump\(out \/ 'plan\.json', plan\)/,
      "    if want_voice:\n        raise ValueError('配音未启用')\n\n    dump(out / 'plan.json', plan)",
    );
  }
  return Buffer.from(source);
}
