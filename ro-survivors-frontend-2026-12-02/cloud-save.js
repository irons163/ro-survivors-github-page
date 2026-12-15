const copy = {
  title: ["Partida en la nube", "Cloud save", "雲端存檔", "Save na nuvem", "クラウドセーブ"],
  close: ["Cerrar", "Close", "關閉", "Fechar", "閉じる"],
  cancel: ["Cancelar", "Cancel", "取消", "Cancelar", "キャンセル"],
  email: ["Correo electrónico", "Email", "電子郵件", "E-mail", "メールアドレス"],
  code: ["Código de verificación", "Verification code", "驗證碼", "Código de verificação", "確認コード"],
  send: ["Enviar código", "Send code", "寄送驗證碼", "Enviar código", "コードを送信"],
  verify: ["Entrar", "Sign in", "登入", "Entrar", "ログイン"],
  changeEmail: ["Cambiar correo", "Change email", "更換信箱", "Alterar e-mail", "メールアドレスを変更"],
  signOut: ["Cerrar sesión", "Sign out", "登出", "Sair", "ログアウト"],
  loginHint: ["Usa el mismo correo en cada dispositivo.", "Use the same email on each device.", "請在每台裝置使用同一個信箱登入。", "Use o mesmo e-mail em cada dispositivo.", "各端末で同じメールアドレスを使ってください。"],
  sender: ["El correo llegará de {sender}.", "The verification email comes from {sender}.", "驗證信的寄件者會顯示為 {sender}。", "O e-mail chegará de {sender}.", "確認メールの差出人は {sender} です。"],
  sent: ["Código enviado a {email}.", "Code sent to {email}.", "驗證碼已寄到 {email}。", "Código enviado para {email}.", "{email} に確認コードを送信しました。"],
  refresh: ["Actualizar", "Refresh", "重新整理", "Atualizar", "更新"],
  noBackup: ["Aún no hay un respaldo en la nube.", "No cloud backup yet.", "目前沒有雲端備份。", "Ainda não há backup na nuvem.", "クラウドにバックアップはまだありません。"],
  latest: ["Respaldo en la nube · {date}", "Cloud backup · {date}", "雲端備份時間 · {date}", "Backup na nuvem · {date}", "クラウドバックアップ · {date}"],
  manual: ["Sube un respaldo antes de cambiar de dispositivo.", "Back up here before switching devices.", "換裝置前請先上傳最新進度。", "Faça um backup antes de trocar de dispositivo.", "端末を替える前にここでバックアップしてください。"],
  upload: ["Subir progreso", "Back up this device", "備份這台裝置", "Fazer backup deste dispositivo", "この端末をバックアップ"],
  restore: ["Restaurar respaldo", "Restore backup", "還原雲端備份", "Restaurar backup", "バックアップを復元"],
  replaceCloud: ["Reemplazar respaldo", "Replace cloud backup", "覆蓋雲端備份", "Substituir backup", "クラウドのバックアップを上書き"],
  restoreConfirm: ["Respaldar y restaurar", "Back up and restore", "備份並還原", "Fazer backup e restaurar", "バックアップして復元"],
  localPreview: ["Partida de este navegador", "Save on this device", "這台裝置的存檔", "Save deste dispositivo", "この端末のセーブ"],
  restoreWarning: ["Se guardará una copia en el historial antes de reemplazar la partida de este navegador.", "Your current save will be backed up in history before it is replaced.", "確認後會先將目前進度存入「存檔紀錄」，再套用雲端備份。", "O save atual será salvo no histórico antes de ser substituído.", "現在のセーブを履歴に保存してから置き換えます。"],
  download: ["Descargar copia anterior", "Download previous save", "下載還原前的存檔", "Baixar save anterior", "復元前のセーブをダウンロード"],
  busy: ["Conectando…", "Working…", "處理中…", "Processando…", "処理中…"],
  completeUpload: ["Respaldo en la nube guardado.", "Cloud backup saved.", "已儲存雲端備份。", "Backup salvo na nuvem.", "クラウドにバックアップしました。"],
  completeRestore: ["Partida restaurada en este navegador.", "Save restored in this browser.", "已在這個瀏覽器還原存檔。", "Save restaurado neste navegador.", "このブラウザーにセーブを復元しました。"],
  connection: ["No se pudo acceder a la nube. Inténtalo de nuevo.", "Could not access cloud saves. Try again.", "無法連線至雲端存檔。請再試一次。", "Falha ao acessar a nuvem. Tente novamente.", "クラウドに接続できませんでした。もう一度お試しください。"],
  emailError: ["No se pudo enviar el código. Revisa el correo o inténtalo más tarde.", "Could not send the code. Check the address or try again later.", "無法寄送驗證碼。請確認信箱或稍後再試。", "Falha ao enviar o código. Confira o e-mail ou tente mais tarde.", "コードを送信できませんでした。アドレスを確認するか、しばらくしてからお試しください。"],
  rateLimit: ["Espera un momento antes de pedir otro código.", "Wait a moment before requesting another code.", "請稍等片刻，再索取新的驗證碼。", "Aguarde antes de pedir outro código.", "しばらく待ってからコードを再送信してください。"],
  invalidCode: ["El código no es válido o ha caducado. Revísalo o pide otro.", "The code is invalid or expired. Check it or request another.", "驗證碼錯誤或已過期。請確認或重新索取。", "Código inválido ou expirado. Confira ou solicite outro.", "コードが無効か期限切れです。確認するか、再送信してください。"],
  uploadConflict: ["El respaldo cambió en otro dispositivo. Revisa la fecha antes de volver a subir.", "Another device updated the backup. Review the new date before backing up again.", "另一台裝置已更新備份。請確認最新時間，再重新上傳。", "Outro dispositivo atualizou o backup. Confira a data antes de enviar de novo.", "別の端末でバックアップが更新されました。日時を確認してからやり直してください。"],
  invalidSave: ["La partida no es compatible con esta versión.", "This save is incompatible with this version.", "這份存檔與目前版本不相容。", "O save é incompatível com esta versão.", "現在のバージョンではこのセーブを使用できません。"],
  emptyLocal: ["No hay progreso en este navegador para subir.", "There is no progress in this browser to back up.", "這個瀏覽器目前沒有可備份的進度。", "Não há progresso neste navegador para salvar.", "このブラウザーにはバックアップできる進捗がありません。"],
  localChanged: ["La partida local cambió. Revisa de nuevo el respaldo.", "The local save changed. Preview the backup again.", "本機進度已變更，請重新預覽備份。", "O save local mudou. Revise o backup novamente.", "ローカルセーブが変更されました。もう一度バックアップを確認してください。"],
  localWrite: ["No se pudo restaurar la partida en este navegador.", "Could not restore the save in this browser.", "無法在這個瀏覽器還原存檔。", "Falha ao restaurar o save neste navegador.", "このブラウザーにセーブを復元できませんでした。"],
};

const table = "ro_cloud_saves";
const metadata = "revision,updated_at";
const configUrl = new URL("./cloud-save-config.json", import.meta.url);

async function loadConfig() {
  try {
    const response = await fetch(configUrl);
    if (!response.ok) return null;
    const {supabaseUrl, publishableKey, emailSender, allowedOrigins} = await response.json();
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
    if (allowedOrigins !== undefined && !local &&
        (!Array.isArray(allowedOrigins) || !allowedOrigins.includes(location.origin))) return null;
    const url = new URL(supabaseUrl);
    if (url.username || url.password || url.search || url.hash) return null;
    if (url.protocol !== "https:" && !(url.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))) return null;
    if (typeof publishableKey !== "string") return null;
    const key = publishableKey.startsWith("sb_publishable_")
      || /^[\w-]+\.[\w-]+\.[\w-]+$/.test(publishableKey)
      && JSON.parse(atob(publishableKey.split(".")[1].replaceAll("-", "+").replaceAll("_", "/"))).role === "anon";
    return key ? {url: url.href.replace(/\/$/, ""), publishableKey, emailSender} : null;
  } catch {
    return null;
  }
}

function check({data, error}) {
  if (error) throw error;
  return data;
}

async function writeBackup(client, owner, revision, save) {
  const rows = client.from(table);
  if (!revision) {
    const result = await rows.insert({owner_id: owner, save}).select(metadata).single();
    return result.error?.code === "23505" ? null : check(result);
  }
  return check(await rows.update({save}).eq("owner_id", owner).eq("revision", revision)
    .select(metadata).maybeSingle());
}

export async function installCloudSave({translate, canManage, readLocal, snapshot, validate, summarize, restore}) {
  const dialog = document.getElementById("cloud-save");
  if (!dialog) return;
  const config = await loadConfig();
  if (!config) return;

  document.body.classList.add("cloud-save-enabled");
  document.querySelector('#splash [data-sp-tab="guest"]').click();
  const openers = [document.getElementById("sp-cloud"), document.getElementById("save-cloud")];
  const title = dialog.querySelector("h2");
  const close = document.getElementById("cloud-save-close");
  const content = document.getElementById("cloud-save-content");
  const actions = document.getElementById("cloud-save-actions");
  const status = document.getElementById("cloud-save-status");
  const download = document.getElementById("cloud-save-download");
  let client, user, remote, preview, pendingEmail, backupLink, notice;
  let address = "";
  let busy = false;
  let dialogGeneration = 0;

  function label(key, values = {}) {
    return translate(...copy[key]).replace(/\{(\w+)\}/g, (_, name) => values[name]);
  }

  function paragraph(key, values, parent = content) {
    const p = document.createElement("p");
    p.textContent = label(key, values);
    parent.append(p);
  }

  function action(key, onClick, {primary = false, parent = actions, form} = {}) {
    const button = document.createElement("button");
    button.type = form ? "submit" : "button";
    if (form) button.setAttribute("form", form.id);
    button.className = primary ? "ro-btn primary" : "ro-btn";
    button.textContent = label(key);
    button.disabled = busy;
    if (onClick) button.onclick = onClick;
    parent.append(button);
  }

  function render() {
    title.textContent = label("title");
    close.textContent = label("close");
    for (const button of openers) button.textContent = label("title");
    if (!dialog.open) return;
    const focus = dialog.contains(document.activeElement) && ![title, close].includes(document.activeElement);
    content.replaceChildren();
    actions.replaceChildren();
    download.replaceChildren();
    status.textContent = busy ? label("busy") : notice ? label(notice.key) : "";
    status.toggleAttribute("data-error", !busy && Boolean(notice?.error));

    if (!client) {
      action("refresh", () => run(connect));
    } else if (!user) {
      renderLogin();
    } else if (preview) {
      renderPreview();
    } else {
      renderAccount();
    }
    if (backupLink) {
      backupLink.textContent = label("download");
      download.append(backupLink);
    }
    if (focus || !dialog.contains(document.activeElement)) {
      (content.querySelector("input:enabled") ?? title).focus();
    }
  }

  function renderLogin() {
    const verifying = Boolean(pendingEmail);
    paragraph(verifying ? "sent" : "loginHint", {email: pendingEmail});
    if (typeof config.emailSender === "string" && config.emailSender) {
      paragraph("sender", {sender: config.emailSender});
    }
    const form = document.createElement("form");
    form.id = "cloud-save-login";
    const field = document.createElement("label");
    field.textContent = label(verifying ? "code" : "email");
    const input = document.createElement("input");
    input.required = true;
    input.disabled = busy;
    input.spellcheck = false;
    if (verifying) {
      input.inputMode = "numeric";
      input.autocomplete = "one-time-code";
      input.pattern = "[0-9]{6,10}";
      input.maxLength = 10;
    } else {
      input.type = "email";
      input.autocomplete = "email";
      input.value = address;
      input.oninput = () => { address = input.value; };
    }
    field.append(input);
    form.append(field);
    content.append(form);
    form.onsubmit = event => {
      event.preventDefault();
      if (!busy) {
        if (verifying) void run(() => verify(input.value), "invalidCode");
        else void run(sendCode, "emailError");
      }
    };
    if (verifying) {
      action("changeEmail", () => { pendingEmail = undefined; notice = undefined; render(); });
      action("send", () => run(sendCode, "emailError"));
    }
    action(verifying ? "verify" : "send", null, {primary: true, form});
  }

  function cloudDate(row) {
    return new Date(row.updated_at).toLocaleString(document.documentElement.lang);
  }

  function renderAccount() {
    const identity = document.createElement("p");
    identity.textContent = user.email;
    content.append(identity);
    if (remote) paragraph("latest", {date: cloudDate(remote)});
    if (remote === null) paragraph("noBackup");
    paragraph("manual");
    action("signOut", () => run(signOut));
    action("refresh", () => run(() => loadRemote(user.id)));
    if (remote) action("restore", () => run(previewRestore));
    if (remote !== undefined) action("upload", () => run(previewUpload, "invalidSave"), {primary: true});
  }

  function renderPreview() {
    if (preview.mode === "restore" || remote) paragraph("latest", {date: cloudDate(preview.row)});
    if (preview.mode === "upload") paragraph("localPreview");
    content.append(summarize(preview.save));
    if (preview.mode === "restore") paragraph("restoreWarning");
    action("cancel", () => { preview = undefined; render(); });
    action(preview.mode === "restore" ? "restoreConfirm" : remote ? "replaceCloud" : "upload",
      () => run(confirmPreview, preview.mode === "restore" ? "localWrite" : "connection"), {primary: true});
  }

  function result(key, error = false) {
    notice = {key, error};
  }

  async function run(work, fallback = "connection") {
    if (busy) return;
    busy = true;
    notice = undefined;
    render();
    try {
      await work();
    } catch (error) {
      result(error?.status === 429 ? "rateLimit" : fallback, true);
    } finally {
      busy = false;
      render();
    }
  }

  function setUser(next) {
    if (user?.id !== next?.id) {
      remote = undefined;
      preview = undefined;
      pendingEmail = undefined;
      notice = undefined;
      backupLink = undefined;
    }
    user = next;
  }

  async function connect() {
    if (!client) {
      const {createClient} = await import("./vendor/supabase-client.js");
      const storageKey = `ro-survivors.cloud-auth.v1:${config.url}:${new URL(".", document.baseURI).pathname}`;
      client = createClient(config.url, config.publishableKey, {
        auth: {storageKey, detectSessionInUrl: false, flowType: "pkce"},
      });
      client.auth.onAuthStateChange((_, session) => {
        const changed = user?.id !== session?.user?.id;
        setUser(session?.user);
        if (changed && !busy) render();
      });
    }
    const {session} = check(await client.auth.getSession());
    setUser(session?.user);
    if (user) await loadRemote(user.id);
  }

  async function sendCode() {
    const email = (pendingEmail ?? address).trim();
    const generation = dialogGeneration;
    check(await client.auth.signInWithOtp({email, options: {shouldCreateUser: true}}));
    if (dialog.open && dialogGeneration === generation && !user) pendingEmail = email;
  }

  async function verify(token) {
    const signedIn = check(await client.auth.verifyOtp({email: pendingEmail, token: token.trim(), type: "email"}));
    setUser(signedIn.session?.user);
    if (!user) throw new Error("Missing session");
    address = "";
    try {
      await loadRemote(user.id);
    } catch {
      result("connection", true);
    }
  }

  async function signOut() {
    check(await client.auth.signOut({scope: "local"}));
    setUser(undefined);
    address = "";
  }

  function readRemote(owner, fields = metadata) {
    return client.from(table).select(fields).eq("owner_id", owner).maybeSingle();
  }

  async function loadRemote(owner) {
    const row = check(await readRemote(owner));
    if (user?.id === owner) remote = row;
  }

  function previewUpload() {
    const save = snapshot(readLocal());
    if (!save) {
      result("emptyLocal", true);
      return;
    }
    preview = {mode: "upload", save: validate(save), owner: user.id, row: remote};
  }

  async function previewRestore() {
    const owner = user.id;
    const generation = dialogGeneration;
    const previous = readLocal();
    const row = check(await readRemote(owner, metadata + ",save"));
    if (!dialog.open || dialogGeneration !== generation || user?.id !== owner) return;
    if (!row) {
      remote = null;
      return;
    }
    const {save, ...latest} = row;
    remote = latest;
    try {
      preview = {mode: "restore", owner, row: latest, save: validate(save), previous};
    } catch {
      result("invalidSave", true);
    }
  }

  async function confirmPreview() {
    const selected = preview;
    if (user?.id !== selected.owner || !canManage()) return;
    preview = undefined;
    if (selected.mode === "restore") {
      const current = readLocal();
      if (current.size !== selected.previous.size ||
          [...current].some(([key, value]) => selected.previous.get(key) !== value)) {
        result("localChanged", true);
        return;
      }
      const generation = dialogGeneration;
      const isCurrent = () => dialog.open && dialogGeneration === generation && user?.id === selected.owner && canManage();
      await restore(selected.save, current, isCurrent, link => { backupLink = link; });
      if (isCurrent()) result("completeRestore");
      return;
    }
    const row = await writeBackup(client, selected.owner, selected.row?.revision, selected.save);
    if (user?.id !== selected.owner) return;
    if (row) {
      remote = row;
      result("completeUpload");
    } else {
      remote = undefined;
      try {
        await loadRemote(selected.owner);
      } finally {
        if (user?.id === selected.owner) result("uploadConflict", true);
      }
    }
  }

  close.onclick = () => dialog.close();
  dialog.addEventListener("keydown", event => event.stopPropagation());
  dialog.addEventListener("close", () => {
    dialogGeneration++;
    preview = undefined;
    pendingEmail = undefined;
    backupLink = undefined;
    address = "";
    notice = undefined;
  });
  for (const button of openers) {
    button.hidden = false;
    button.onkeydown = event => event.stopPropagation();
    button.onclick = () => {
      if (!canManage() || dialog.open) return;
      dialog.showModal();
      title.focus();
      render();
      void run(connect);
    };
  }
  window.addEventListener("ro-lang", render);
  render();
}
