import {progressDigest, reconcileProgress, sameProgress} from "./cloud-save-sync.js";
import {installGameFriends} from "./standalone-friends.js";

const copy = {
  title: ["Partida en la nube", "Cloud save", "雲端存檔", "Save na nuvem", "クラウドセーブ"],
  register: ["Crear cuenta", "Create account", "註冊帳號", "Criar conta", "新規登録"],
  registerCode: ["Confirmar registro", "Confirm registration", "驗證並註冊", "Confirmar cadastro", "登録を確認"],
  registerSent: ["Si puedes registrarte con {email}, recibirás un código. Si ya tienes una cuenta, inicia sesión.", "If you can register with {email}, you’ll receive a code. If you already have an account, sign in.", "若 {email} 可以註冊，你會收到驗證碼。已有帳號的玩家請直接登入。", "Se for possível se cadastrar com {email}, você receberá um código. Se já tiver conta, entre.", "{email} で登録できる場合は確認コードが届きます。アカウントをお持ちの場合はログインしてください。"],
  registerError: ["No se pudo iniciar el registro. Comprueba tus datos o inicia sesión si ya tienes cuenta.", "Couldn't start registration. Check your details or sign in if you already have an account.", "無法開始註冊。請檢查輸入資料，已有帳號則可直接登入。", "Não foi possível iniciar o cadastro. Confira seus dados ou entre se já tiver conta.", "登録を開始できませんでした。入力内容を確認するか、既存のアカウントでログインしてください。"],
  loginEntry: ["Entrar / Partida en la nube", "Sign in / Cloud save", "登入／雲端存檔", "Entrar / Save na nuvem", "ログイン／クラウドセーブ"],
  close: ["Cerrar", "Close", "關閉", "Fechar", "閉じる"],
  friends: ["Amigos", "Friends", "好友", "Amigos", "フレンド"],
  cancel: ["Cancelar", "Cancel", "取消", "Cancelar", "キャンセル"],
  email: ["Correo electrónico", "Email", "電子郵件", "E-mail", "メールアドレス"],
  code: ["Código de verificación", "Verification code", "驗證碼", "Código de verificação", "確認コード"],
  send: ["Enviar código", "Send code", "寄送驗證碼", "Enviar código", "コードを送信"],
  verify: ["Entrar", "Sign in", "登入", "Entrar", "ログイン"],
  password: ["Contraseña", "Password", "密碼", "Senha", "パスワード"],
  confirmPassword: ["Repite la contraseña", "Confirm password", "再次輸入密碼", "Confirme a senha", "パスワードを再入力"],
  useCode: ["Entrar con código", "Sign in with a code", "使用驗證碼登入", "Entrar com código", "確認コードでログイン"],
  usePassword: ["Entrar con contraseña", "Sign in with password", "使用密碼登入", "Entrar com senha", "パスワードでログイン"],
  forgotPassword: ["Olvidé mi contraseña", "Forgot password", "忘記密碼", "Esqueci minha senha", "パスワードを忘れた場合"],
  passwordSettings: ["Configurar contraseña", "Set or change password", "設定／更改密碼", "Definir ou alterar senha", "パスワードの設定・変更"],
  savePassword: ["Guardar contraseña", "Save password", "儲存密碼", "Salvar senha", "パスワードを保存"],
  checkEmail: ["Verifica {email} para cambiar la contraseña.", "Verify {email} to set or change your password.", "請驗證 {email}，再設定或更改密碼。", "Verifique {email} para definir ou alterar a senha.", "パスワードの設定・変更には {email} の確認が必要です。"],
  sharedPassword: ["La contraseña se aplica a la cuenta compartida con {service}.", "This password also applies to your shared {service} account.", "更改密碼會一併更新與 {service} 共用的帳號密碼。", "Esta senha também vale para sua conta compartilhada com {service}.", "このパスワードは {service} と共有するアカウントにも適用されます。"],
  sharedRegistration: ["La cuenta también se puede usar en {service}.", "You can also use this account on {service}.", "此帳號可在 RO Survivors 和 {service} 使用。", "Esta conta também pode ser usada no {service}.", "このアカウントは {service} でも使用できます。"],
  passwordRule: ["Usa al menos 12 caracteres.", "Use at least 12 characters.", "密碼請至少輸入 12 個字元。", "Use pelo menos 12 caracteres.", "パスワードは12文字以上にしてください。"],
  passwordTooLong: ["La contraseña no puede superar 72 bytes.", "Use a password of at most 72 bytes.", "密碼最多 72 位元組。", "A senha pode ter no máximo 72 bytes.", "パスワードは72バイト以下にしてください。"],
  passwordMismatch: ["Las contraseñas no coinciden.", "The passwords do not match.", "兩次輸入的密碼不同。", "As senhas não coincidem.", "パスワードが一致しません。"],
  passwordExpired: ["Verifica tu correo de nuevo.", "Verify your email again.", "請重新驗證信箱。", "Verifique seu e-mail novamente.", "メールアドレスをもう一度確認してください。"],
  passwordSaved: ["Contraseña guardada.", "Password saved.", "密碼已儲存。", "Senha salva.", "パスワードを保存しました。"],
  passwordSaveError: ["No se pudo guardar la contraseña.", "Could not save the password.", "無法儲存密碼。", "Falha ao salvar a senha.", "パスワードを保存できませんでした。"],
  passwordLoginError: ["Revisa tu correo y contraseña o usa un código.", "Check your email and password or use an email code.", "請檢查 Email 和密碼，或改用驗證碼登入。", "Confira o e-mail e a senha ou use um código.", "メールアドレスとパスワードを確認するか、メールコードを使ってください。"],
  playerId: ["ID de jugador", "Player ID", "玩家 ID", "ID de jogador", "プレイヤーID"],
  playerIdentity: ["ID de jugador · {handle}", "Player ID · {handle}", "玩家 ID · {handle}", "ID de jogador · {handle}", "プレイヤーID · {handle}"],
  choosePlayerId: ["Elegir ID de jugador", "Choose player ID", "設定玩家 ID", "Escolher ID de jogador", "プレイヤーIDを設定"],
  playerIdRule: ["Elige de 3 a 20 letras de la a a la z, números o guiones bajos. El ID es fijo.", "Use 3–20 letters a–z, digits or underscores. Your ID is permanent.", "可用 3–20 個英文字母、數字或底線，儲存後固定。", "Use de 3 a 20 letras a–z, dígitos ou sublinhados. O ID é permanente.", "英小文字、数字、アンダースコアを3〜20文字で入力してください。IDは固定です。"],
  playerIdTaken: ["Ese ID ya está en uso.", "That player ID is already taken.", "這個玩家 ID 已有人使用。", "Esse ID já está em uso.", "このプレイヤーIDは使用されています。"],
  savePlayerId: ["Guardar ID de jugador", "Save player ID", "儲存玩家 ID", "Salvar ID de jogador", "プレイヤーIDを保存"],
  playerIdSaved: ["ID de jugador guardado.", "Player ID saved.", "玩家 ID 已儲存。", "ID de jogador salvo.", "プレイヤーIDを保存しました。"],
  playerIdError: ["No se pudo guardar el ID de jugador.", "Could not save the player ID.", "無法儲存玩家 ID。", "Falha ao salvar o ID de jogador.", "プレイヤーIDを保存できませんでした。"],
  reloadPlayerId: ["Volver a cargar el ID de jugador", "Reload player ID", "重新讀取玩家 ID", "Recarregar ID de jogador", "プレイヤーIDを再読み込み"],
  changeEmail: ["Cambiar correo", "Change email", "更換信箱", "Alterar e-mail", "メールアドレスを変更"],
  signOut: ["Cerrar sesión", "Sign out", "登出", "Sair", "ログアウト"],
  loginHint: ["Usa el mismo correo en cada dispositivo.", "Use the same email on each device.", "請在每台裝置使用同一個信箱登入。", "Use o mesmo e-mail em cada dispositivo.", "各端末で同じメールアドレスを使ってください。"],
  sender: ["El correo llegará de {sender}.", "The verification email comes from {sender}.", "驗證信的寄件者會顯示為 {sender}。", "O e-mail chegará de {sender}.", "確認メールの差出人は {sender} です。"],
  emailSubject: ["Busca el mensaje con el asunto «{subject}».", "Look for the email titled “{subject}”.", "請找主旨為「{subject}」的信件。", "Procure o e-mail com o assunto “{subject}”.", "件名「{subject}」のメールを確認してください。"],
  sent: ["Código enviado a {email}.", "Code sent to {email}.", "驗證碼已寄到 {email}。", "Código enviado para {email}.", "{email} に確認コードを送信しました。"],
  refresh: ["Actualizar", "Refresh", "重新整理", "Atualizar", "更新"],
  noBackup: ["Aún no hay un respaldo en la nube.", "No cloud backup yet.", "目前沒有雲端備份。", "Ainda não há backup na nuvem.", "クラウドにバックアップはまだありません。"],
  latest: ["Respaldo en la nube · {date}", "Cloud backup · {date}", "雲端備份時間 · {date}", "Backup na nuvem · {date}", "クラウドバックアップ · {date}"],
  automatic: ["Sincronización automática activa.", "Automatic sync is on.", "已開啟自動同步。", "Sincronização automática ativa.", "自動同期が有効です。"],
  syncBusy: ["Sincronizando…", "Syncing…", "同步中…", "Sincronizando…", "同期中…"],
  synced: ["Partida sincronizada.", "Progress synced.", "進度已同步。", "Progresso sincronizado.", "進捗を同期しました。"],
  syncPending: ["Se restaurará al volver al menú.", "The cloud save will load when you return to the menu.", "回到首頁或角色選擇後會載入雲端進度。", "O save da nuvem será carregado ao voltar ao menu.", "メニューに戻るとクラウドセーブを読み込みます。"],
  syncTab: ["Cierra las otras pestañas del juego para restaurar.", "Close other game tabs to load cloud progress.", "關閉其他遊戲分頁後，會載入雲端進度。", "Feche as outras abas do jogo para carregar o progresso na nuvem.", "他のゲームタブを閉じるとクラウドの進捗を読み込みます。"],
  syncConflict: ["La partida local y la de la nube son distintas. Elige cuál conservar.", "Local and cloud progress differ. Choose which save to keep.", "本機和雲端進度不同，請選擇要保留的存檔。", "O save local e o da nuvem são diferentes. Escolha qual manter.", "端末とクラウドの進捗が異なります。残すセーブを選んでください。"],
  syncOffline: ["Sin conexión. La partida se sincronizará al reconectar.", "Offline. Progress will sync when you reconnect.", "目前離線，重新連線後會再同步。", "Offline. O progresso será sincronizado ao reconectar.", "オフラインです。再接続時に同期します。"],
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
const profiles = "ro_player_profiles";
const passwordProofMs = 10 * 60 * 1000;
const metadata = "revision,updated_at";
const configUrl = new URL("./cloud-save-config.json", import.meta.url);

async function loadConfig() {
  try {
    const response = await fetch(configUrl, {signal: AbortSignal.timeout(8000)});
    if (!response.ok) return null;
    const {supabaseUrl, publishableKey, emailSender, sharedAccountService, emailRedirectTo, emailSubject, allowedOrigins, friendsEnabled} = await response.json();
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
    return key ? {url: url.href.replace(/\/$/, ""), publishableKey, emailSender, sharedAccountService, emailRedirectTo, emailSubject, friendsEnabled: friendsEnabled === true} : null;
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

export async function installCloudSave({translate, canManage, canRestore, readLocal, snapshot, hasLocal, validate, summarize, restore}) {
  const dialog = document.getElementById("cloud-save");
  if (!dialog) return;
  const config = await loadConfig();
  if (!config) return;

  document.body.classList.add("cloud-save-enabled");
  document.querySelector('#splash [data-sp-tab="guest"]').click();
  const splashAccount = document.getElementById("sp-account-entry");
  const splashLogin = document.getElementById("sp-cloud");
  const splashRegister = document.getElementById("sp-create-account");
  const selectAccount = document.getElementById("save-cloud");
  const openers = [splashLogin, selectAccount];
  const syncLabels = [...document.querySelectorAll(".cloud-sync-status")];
  const storageKey = `ro-survivors.cloud-auth.v1:${config.url}:${new URL(".", document.baseURI).pathname}`;
  const baseKey = `${storageKey}:progress`;
  const syncInterval = 4000;
  const remoteInterval = 20000;
  let syncPromise, syncState, lastLocal;
  let lastSync = 0;
  let authGeneration = 0;
  const title = dialog.querySelector("h2");
  const close = document.getElementById("cloud-save-close");
  const content = document.getElementById("cloud-save-content");
  const actions = document.getElementById("cloud-save-actions");
  const status = document.getElementById("cloud-save-status");
  const download = document.getElementById("cloud-save-download");
  let client, user, remote, preview, pendingEmail, backupLink, notice;
  let address = "";
  let accountView = "password";
  let playerId;
  let passwordProof;
  let busy = false;
  let dialogGeneration = 0;
  const friends = config.friendsEnabled ? installGameFriends({
    translate,
    getClient: () => client,
    getOwner: () => user?.id,
    canOpenAccount: canManage,
    openAccount: () => openers.find(button => button.getClientRects().length)?.click(),
  }) : null;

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
    title.textContent = label(user ? "title" : accountView === "register" ? "register" : "verify");
    close.textContent = label("close");
    splashLogin.textContent = label(user ? "title" : "verify");
    splashRegister.textContent = label("register");
    splashRegister.hidden = Boolean(user);
    selectAccount.textContent = label(user ? "title" : "loginEntry");
    splashLogin.disabled = splashRegister.disabled = selectAccount.disabled = busy;
    const syncText = user && syncState ? label(syncState.key) : "";
    for (const indicator of syncLabels) {
      indicator.hidden = !syncText;
      if (indicator.textContent !== syncText) indicator.textContent = syncText;
      indicator.toggleAttribute("data-error", Boolean(syncState?.error));
    }
    if (!dialog.open) return;
    const focus = dialog.contains(document.activeElement) && ![title, close].includes(document.activeElement);
    content.replaceChildren();
    actions.replaceChildren();
    download.replaceChildren();
    const message = notice ?? syncState;
    status.textContent = busy ? label("busy") : message ? label(message.key) : "";
    status.toggleAttribute("data-error", !busy && Boolean(message?.error));

    if (!client) {
      action("refresh", () => run(connect));
    } else if (accountView === "setPassword" && user) {
      renderPasswordSettings();
    } else if (accountView === "playerId" && user) {
      renderPlayerIdSettings();
    } else if (!user || accountView === "verifyPassword") {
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

  function showAccountView(view) {
    accountView = view;
    pendingEmail = undefined;
    notice = undefined;
    render();
  }

  function formFor(id, submit) {
    const form = document.createElement("form");
    form.id = id;
    form.onsubmit = event => {
      event.preventDefault();
      if (!busy) submit(new FormData(form));
    };
    content.append(form);
    return form;
  }

  function field(form, key, attributes = {}) {
    const labelElement = document.createElement("label");
    const input = document.createElement("input");
    labelElement.textContent = label(key);
    input.name = key;
    input.required = true;
    input.disabled = busy;
    input.spellcheck = false;
    for (const [name, value] of Object.entries(attributes)) input.setAttribute(name, value);
    labelElement.append(input);
    form.append(labelElement);
    return input;
  }

  function emailField(form) {
    const input = field(form, "email", {type: "email", autocomplete: "username"});
    input.value = address;
    input.oninput = () => { address = input.value; };
  }

  function renderLogin() {
    if (accountView === "password") {
      paragraph("loginHint");
      const form = formFor("cloud-save-login", data => run(() => loginWithPassword(address.trim(), data.get("password")), "passwordLoginError"));
      emailField(form);
      field(form, "password", {type: "password", autocomplete: "current-password"});
      action("useCode", () => showAccountView("code"));
      action("forgotPassword", () => showAccountView("resetPassword"));
      action("register", () => showAccountView("register"));
      action("verify", null, {primary: true, form});
      return;
    }

    const verifying = Boolean(pendingEmail);
    const registering = accountView === "register";
    if (registering && !verifying) {
      renderRegistration();
      return;
    }
    const verifyPassword = accountView === "verifyPassword";
    const resetPassword = accountView === "resetPassword";
    if (verifying) paragraph(registering ? "registerSent" : "sent", {email: pendingEmail});
    else if (verifyPassword || resetPassword && address) paragraph("checkEmail", {email: verifyPassword ? user.email : address});
    else paragraph("loginHint");
    if (typeof config.emailSender === "string" && config.emailSender) paragraph("sender", {sender: config.emailSender});
    if (verifying && config.emailSubject) paragraph("emailSubject", {subject: config.emailSubject});

    const form = formFor("cloud-save-login", data => verifying
      ? run(() => verify(data.get("code")), "invalidCode")
      : run(sendCode, "emailError"));
    if (verifying) {
      field(form, "code", {inputmode: "numeric", autocomplete: "one-time-code", pattern: "[0-9]{6,10}", maxlength: "10"});
    } else if (!verifyPassword) {
      emailField(form);
    }

    action(verifyPassword ? "cancel" : "usePassword", () => showAccountView(verifyPassword ? "account" : "password"));
    if (verifying) {
      if (!verifyPassword) action("changeEmail", () => showAccountView(accountView));
      action("send", () => run(sendCode, "emailError"));
    }
    action(registering ? "registerCode" : verifying ? "verify" : "send", null, {primary: true, form});
  }

  function newPassword(data) {
    const password = data.get("password");
    if (password !== data.get("confirmPassword")) result("passwordMismatch", true);
    else if (Array.from(password).length < 12) result("passwordRule", true);
    else if (new TextEncoder().encode(password).length > 72) result("passwordTooLong", true);
    else return password;
    status.textContent = label(notice.key);
    status.setAttribute("data-error", "");
  }

  function newPasswordFields(form) {
    field(form, "password", {type: "password", autocomplete: "new-password"});
    field(form, "confirmPassword", {type: "password", autocomplete: "new-password"});
  }

  function renderRegistration() {
    if (config.sharedAccountService) paragraph("sharedRegistration", {service: config.sharedAccountService});
    paragraph("passwordRule");
    const form = formFor("cloud-save-registration", data => {
      const password = newPassword(data);
      if (password) void run(() => registerAccount(address.trim(), password), "registerError");
    });
    emailField(form);
    newPasswordFields(form);
    action("usePassword", () => showAccountView("password"));
    action("register", null, {primary: true, form});
  }

  function hasPasswordProof() {
    return Boolean(user && passwordProof?.owner === user.id && Date.now() < passwordProof.expiresAt);
  }

  function renderPasswordSettings() {
    if (config.sharedAccountService) paragraph("sharedPassword", {service: config.sharedAccountService});
    paragraph("passwordRule");
    const form = formFor("cloud-save-password", data => {
      const password = newPassword(data);
      if (password) void run(() => savePassword(password), "passwordSaveError");
    });
    const username = document.createElement("input");
    username.type = "email";
    username.autocomplete = "username";
    username.name = "email";
    username.value = user.email;
    username.hidden = true;
    form.append(username);
    newPasswordFields(form);
    action("cancel", () => showAccountView("account"));
    action("savePassword", null, {primary: true, form});
  }

  function renderPlayerIdSettings() {
    paragraph("playerIdRule");
    const form = formFor("cloud-save-player-id", data => run(() => choosePlayerId(data.get("playerId")), "playerIdError"));
    field(form, "playerId", {pattern: "[A-Za-z0-9_]{3,20}", maxlength: "20", autocomplete: "off", autocapitalize: "none"});
    action("cancel", () => showAccountView("account"));
    action("savePlayerId", null, {primary: true, form});
  }

  function cloudDate(row) {
    return new Date(row.updated_at).toLocaleString(document.documentElement.lang);
  }

  function renderAccount() {
    const identity = document.createElement("p");
    identity.textContent = user.email;
    content.append(identity);
    if (playerId) paragraph("playerIdentity", {handle: playerId});
    const accountActions = document.createElement("div");
    accountActions.className = "cloud-account-actions";
    action("passwordSettings", () => showAccountView(hasPasswordProof() ? "setPassword" : "verifyPassword"), {parent: accountActions});
    if (playerId === null) action("choosePlayerId", () => showAccountView("playerId"), {parent: accountActions});
    if (playerId === undefined) action("reloadPlayerId", () => run(loadPlayerId, "playerIdError"), {parent: accountActions});
    if (friends) action("friends", () => { dialog.close(); friends.open(); }, {parent: accountActions});
    content.append(accountActions);
    if (remote) paragraph("latest", {date: cloudDate(remote)});
    if (remote === null) paragraph("noBackup");
    paragraph("automatic");
    action("signOut", () => run(signOut));
    action("refresh", () => run(() => synchronize(true)));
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
      if (syncPromise) await syncPromise;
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
      friends?.reset();
      authGeneration++;
      lastSync = 0;
      lastLocal = undefined;
      syncState = undefined;
      remote = undefined;
      preview = undefined;
      pendingEmail = undefined;
      accountView = next ? "account" : "password";
      playerId = undefined;
      passwordProof = undefined;
      notice = undefined;
      backupLink = undefined;
    }
    user = next;
  }

  async function connect() {
    if (!client) {
      const {createClient} = await import("./vendor/supabase-client.js");
      client = createClient(config.url, config.publishableKey, {
        auth: {storageKey, detectSessionInUrl: false, flowType: "pkce"},
        global: {fetch: (url, init) => {
          const timeout = AbortSignal.timeout(10000);
          const signal = init?.signal && AbortSignal.any ? AbortSignal.any([init.signal, timeout]) : timeout;
          return fetch(url, {...init, signal});
        }},
      });
      client.auth.onAuthStateChange((_, session) => {
        const changed = user?.id !== session?.user?.id;
        setUser(session?.user);
        if (changed && !busy) {
          render();
          // Supabase Auth callbacks must return before starting another SDK request.
          setTimeout(scheduleSync, 0);
        }
      });
    }
    const {session} = check(await client.auth.getSession());
    setUser(session?.user);
    if (user) await onSignedIn();
  }

  async function onSignedIn() {
    if (dialog.open) {
      await Promise.all([synchronize(true), loadPlayerId().catch(() => {})]);
    } else {
      await synchronize(true);
    }
  }

  async function loginWithPassword(email, password) {
    const {session} = check(await client.auth.signInWithPassword({email, password}));
    if (!session?.user) throw new Error("Missing session");
    setUser(session.user);
    address = "";
    await onSignedIn();
  }

  async function registerAccount(email, password) {
    const generation = dialogGeneration;
    const {session} = check(await client.auth.signUp({email, password, options: {
      emailRedirectTo: config.emailRedirectTo,
    }}));
    if (session?.user) {
      setUser(session.user);
      address = "";
      await onSignedIn();
    } else if (dialog.open && dialogGeneration === generation && !user) {
      pendingEmail = email;
    }
  }

  async function sendCode() {
    const verifyPassword = accountView === "verifyPassword";
    const email = (pendingEmail ?? (verifyPassword ? user.email : address)).trim();
    const generation = dialogGeneration;
    const owner = user?.id;
    const emailRedirectTo = config.emailRedirectTo;
    if (accountView === "register") {
      check(await client.auth.resend({type: "signup", email, options: {emailRedirectTo}}));
    } else {
      check(await client.auth.signInWithOtp({email, options: {shouldCreateUser: false, emailRedirectTo}}));
    }
    if (dialog.open && dialogGeneration === generation && user?.id === owner) pendingEmail = email;
  }

  async function verify(token) {
    const verifiedView = accountView;
    const generation = dialogGeneration;
    const owner = user?.id;
    const signedIn = check(await client.auth.verifyOtp({email: pendingEmail, token: token.trim(), type: "email"}));
    const next = signedIn.session?.user;
    if (!next || owner && next.id !== owner) throw new Error("Unexpected session");
    setUser(next);
    pendingEmail = undefined;
    address = "";
    passwordProof = {owner: next.id, expiresAt: Date.now() + passwordProofMs};
    accountView = dialog.open && dialogGeneration === generation
      && (verifiedView === "verifyPassword" || verifiedView === "resetPassword") ? "setPassword" : "account";
    await onSignedIn();
  }

  async function savePassword(password) {
    if (!hasPasswordProof()) {
      accountView = "verifyPassword";
      result("passwordExpired", true);
      return;
    }
    check(await client.auth.updateUser({password}));
    passwordProof = undefined;
    accountView = "account";
    result("passwordSaved");
  }

  async function loadPlayerId() {
    const owner = user.id;
    const row = check(await client.from(profiles).select("handle").eq("owner_id", owner).maybeSingle());
    if (user?.id === owner) playerId = row?.handle ?? null;
  }

  async function choosePlayerId(value) {
    const owner = user.id;
    const handle = value.toLowerCase();
    const response = await client.from(profiles).insert({handle}).select("handle").single();
    if (user?.id !== owner) return;
    if (response.error?.code === "23505") {
      await loadPlayerId();
      if (playerId) accountView = "account";
      else result("playerIdTaken", true);
      return;
    }
    playerId = check(response).handle;
    accountView = "account";
    result("playerIdSaved");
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

  function readBase() {
    try {
      const saved = JSON.parse(localStorage.getItem(baseKey) ?? "null");
      return typeof saved?.owner === "string" && typeof saved.revision === "string"
        && /^[a-f0-9]{64}$/.test(saved.digest) ? saved : null;
    } catch {
      return null;
    }
  }

  function remember(owner, row, digest) {
    const record = JSON.stringify({owner, revision: row.revision, digest});
    if (localStorage.getItem(baseKey) !== record) localStorage.setItem(baseKey, record);
    remote = row;
    syncState = {key: "synced"};
  }

  function synchronize(force = false) {
    if (syncPromise) return syncPromise;
    if (!user) return;
    if (!navigator.onLine) {
      if (syncState?.key !== "syncOffline") {
        syncState = {key: "syncOffline"};
        render();
      }
      return;
    }

    const owner = user.id;
    const auth = authGeneration;
    const current = () => user?.id === owner && authGeneration === auth;
    let checked = false;
    const work = async () => {
      const entries = readLocal();
      if (!force && lastLocal && sameProgress(entries, lastLocal) && Date.now() - lastSync < remoteInterval) return;
      checked = true;
      lastLocal = entries;
      lastSync = Date.now();
      syncState = {key: "syncBusy"};
      render();

      const local = snapshot(entries);
      const digest = await progressDigest(local.data);
      const base = readBase();
      let row = check(await readRemote(owner));
      if (!current()) return;

      let cloudSave, cloudDigest;
      if (row && base?.owner === owner && row.revision === base.revision) {
        cloudDigest = base.digest;
      } else if (row) {
        const full = check(await readRemote(owner, metadata + ",save"));
        if (!current()) return;
        if (full) {
          const {save, ...info} = full;
          row = info;
          cloudSave = validateForSync(save);
          if (!cloudSave) return;
          cloudDigest = await progressDigest(cloudSave.data);
        } else {
          row = null;
        }
      }

      if (!current() || !sameProgress(entries, readLocal())) {
        lastSync = 0;
        return;
      }
      remote = row;
      const decision = reconcileProgress({owner, base, local: digest,
        cloud: row && {...row, digest: cloudDigest},
        // An explicit deletion of the last character on an already synced device
        // is progress too. A fresh browser can have only default-valued save keys.
        hasLocal: hasLocal(local) || Boolean(base?.owner === owner && entries.size)});
      if (decision === "conflict") {
        syncState = {key: "syncConflict", error: true};
      } else if (decision === "adopt") {
        remember(owner, row, digest);
      } else if (decision === "upload") {
        const valid = validateForSync(local);
        if (!valid) return;
        const written = await writeBackup(client, owner, row?.revision, valid);
        if (!current()) return;
        if (written) remember(owner, written, digest);
        else {
          lastSync = 0;
          syncState = {key: "syncConflict", error: true};
        }
      } else if (decision === "restore") {
        if (!canRestore() || document.visibilityState !== "visible") {
          syncState = {key: "syncPending"};
          return;
        }
        const mayApply = () => current() && canRestore() && document.visibilityState === "visible";
        const peers = navigator.locks ? (await navigator.locks.query()).held.filter(lock => lock.name === `${baseKey}:tab`) : [];
        if (!mayApply() || peers.length > 1) {
          syncState = {key: peers.length > 1 ? "syncTab" : "syncPending"};
          return;
        }
        if (!cloudSave) {
          const full = check(await readRemote(owner, metadata + ",save"));
          if (full?.revision !== row.revision || !mayApply()) {
            lastSync = 0;
            return;
          }
          cloudSave = validateForSync(full.save);
          if (!cloudSave) return;
        }
        await restore(cloudSave, entries, mayApply);
        if (current()) remember(owner, row, cloudDigest);
      } else {
        syncState = undefined;
      }
    };

    syncPromise = Promise.resolve().then(() => navigator.locks
      ? navigator.locks.request(`${baseKey}:sync`, {ifAvailable: true}, lock => lock && work())
      : work()
    ).catch(() => {
      if (current()) syncState = {key: navigator.onLine ? "connection" : "syncOffline", error: navigator.onLine};
    }).finally(() => {
      syncPromise = undefined;
      if (checked) render();
    });
    return syncPromise;
  }

  function validateForSync(save) {
    try {
      return validate(save);
    } catch {
      syncState = {key: "invalidSave", error: true};
      return null;
    }
  }

  function scheduleSync(event) {
    if (!busy && !preview && (!dialog.open || accountView === "account")
        && (document.visibilityState === "visible" || event?.type === "visibilitychange")) {
      const returnedToMenu = syncState?.key === "syncPending" && canRestore();
      void synchronize(returnedToMenu || event?.type === "online" || event?.type === "visibilitychange");
    }
  }

  function previewUpload() {
    const save = snapshot(readLocal());
    if (!hasLocal(save)) {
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
      if (!sameProgress(current, selected.previous)) {
        result("localChanged", true);
        return;
      }
      const generation = dialogGeneration;
      const isCurrent = () => dialog.open && dialogGeneration === generation && user?.id === selected.owner && canManage();
      const digest = await progressDigest(selected.save.data);
      await restore(selected.save, current, isCurrent, link => { backupLink = link; });
      if (user?.id === selected.owner) remember(selected.owner, selected.row, digest);
      if (isCurrent()) result("completeRestore");
      return;
    }
    const digest = await progressDigest(selected.save.data);
    const row = await writeBackup(client, selected.owner, selected.row?.revision, selected.save);
    if (user?.id !== selected.owner) return;
    if (row) {
      remember(selected.owner, row, digest);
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
    accountView = user ? "account" : "password";
    backupLink = undefined;
    address = "";
    notice = undefined;
  });
  function openAccount(view) {
    if (!canManage() || dialog.open || busy) return;
    accountView = user ? "account" : view;
    dialog.showModal();
    title.focus();
    render();
    void run(connect);
  }
  splashAccount.hidden = false;
  selectAccount.hidden = false;
  for (const button of [...openers, splashRegister]) {
    button.onkeydown = event => event.stopPropagation();
    button.onclick = () => openAccount(button === splashRegister ? "register" : "password");
  }
  window.addEventListener("ro-lang", render);
  window.addEventListener("online", scheduleSync);
  window.addEventListener("ro-local-save-imported", scheduleSync);
  document.addEventListener("visibilitychange", scheduleSync);
  window.setInterval(scheduleSync, syncInterval);
  if (navigator.locks) {
    let tabLock;
    const registerTab = () => {
      tabLock = new AbortController();
      const {signal} = tabLock;
      const hold = () => new Promise(resolve => signal.addEventListener("abort", resolve, {once: true}));
      void navigator.locks.request(`${baseKey}:tab`, {mode: "shared", signal}, hold).catch(() => {});
    };
    registerTab();
    window.addEventListener("pageshow", event => { if (event.persisted) registerTab(); });
    window.addEventListener("pagehide", () => tabLock.abort());
  }
  render();

  // Reuse the existing account session even if the player never opens the cloud dialog.
  if (localStorage.getItem(storageKey)) {
    const start = [...document.querySelectorAll("#sp-play, #sp-town")];
    let queued;
    const deferPlay = event => {
      event.stopImmediatePropagation();
      queued = event.currentTarget;
    };
    for (const button of start) button.addEventListener("click", deferPlay, true);
    void run(connect).finally(() => {
      for (const button of start) button.removeEventListener("click", deferPlay, true);
      if (!dialog.open) queued?.click();
    });
  }
}
