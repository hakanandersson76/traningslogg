import { LANGS, getLang, t as _ } from "../../i18n.js";
import { S } from "../state.js";
import { msgBox } from "../util.js";

// ---- accounts ----
export const PW_CLASSES = (p) => [/[a-zåäö]/, /[A-ZÅÄÖ]/, /\d/, /[^A-Za-zÅÄÖåäö\d]/].filter((r) => r.test(p)).length;
export const PW_RULES = [
  ["Minst 12 tecken", (p) => p.length >= 12],
  ["Minst tre av: små bokstäver, stora bokstäver, siffror, specialtecken", (p) => PW_CLASSES(p) >= 3],
];
export const rulesHTML = (p = "") =>
  `<ul class="rules" id="pwrules">${PW_RULES.map(([t, f]) => `<li class="${f(p) ? "ok" : ""}">${_(t)}</li>`).join("")}</ul><p class="muted" style="margin:2px 0 0;font-size:13px">${_("Inte ditt namn, din e-post eller vanliga ord. Tips: tre–fyra ord med bindestreck och en siffra, t.ex. <i>Sten-Bro-Båt-42</i>.")}</p>`;
export function renderAuth() {
  const m = msgBox(S.authMsg);
  const langPick = `<div class="links" style="margin-top:22px">${Object.entries(LANGS)
    .map(([k, v]) => (k === getLang() ? `<b>${v}</b>` : `<a href="#" data-lang="${k}">${v}</a>`))
    .join("")}</div>`;
  if (S.authMode === "register")
    return `<div class="authwrap"><h2>${_("Skapa konto")}</h2>${S.invite ? `<p class="flash ok">${_("Du har fått en inbjudan. Kontot blir aktivt direkt när du skapat det.")}</p>` : ""}${m}<form data-form="register">
    <div class="two"><div><label for="a-first">${_("Förnamn")}</label><input id="a-first" name="firstName" autocomplete="given-name" required></div><div><label for="a-last">${_("Efternamn")}</label><input id="a-last" name="lastName" autocomplete="family-name" required></div></div>
    <div><label for="a-email">${_("E-post")}</label><input id="a-email" name="email" type="email" autocomplete="email" required></div>
    <div><label for="a-pw">${_("Lösenord")}</label><input id="a-pw" name="password" type="password" autocomplete="new-password" data-rules required>${rulesHTML()}</div>
    <div><label for="a-pw2">${_("Upprepa lösenordet")}</label><input id="a-pw2" name="password2" type="password" autocomplete="new-password" required></div>
    <button class="pri">${_("Skapa konto")}</button></form>
    <div class="links"><a href="#" data-auth="login">${_("Har du redan ett konto? Logga in")}</a></div>${langPick}</div>`;
  if (S.authMode === "forgot")
    return `<div class="authwrap"><h2>${_("Glömt lösenord")}</h2>${m}<p class="muted">${_("Ange din e-post så meddelas administratören. Du får sedan en personlig länk av hen för att välja ett nytt lösenord.")}</p><form data-form="forgot">
    <div><label for="a-email">${_("E-post")}</label><input id="a-email" name="email" type="email" autocomplete="email" required></div><button class="pri">${_("Be om nytt lösenord")}</button></form>
    <div class="links"><a href="#" data-auth="login">${_("Tillbaka till inloggning")}</a></div>${langPick}</div>`;
  if (S.authMode === "reset")
    return `<div class="authwrap"><h2>${_("Välj nytt lösenord")}</h2>${m}<form data-form="reset">
    <div><label for="a-pw">${_("Nytt lösenord")}</label><input id="a-pw" name="password" type="password" autocomplete="new-password" data-rules required>${rulesHTML()}</div>
    <div><label for="a-pw2">${_("Upprepa lösenordet")}</label><input id="a-pw2" name="password2" type="password" autocomplete="new-password" required></div>
    <button class="pri">${_("Spara nytt lösenord")}</button></form><div class="links"><a href="#" data-auth="login">${_("Till inloggning")}</a></div>${langPick}</div>`;
  return `<div class="authwrap"><h2>${_("Logga in")}</h2>${m}<form data-form="login">
    <div><label for="a-email">${_("E-post")}</label><input id="a-email" name="email" type="email" autocomplete="username" required></div>
    <div><label for="a-pw">${_("Lösenord")}</label><input id="a-pw" name="password" type="password" autocomplete="current-password" required></div>
    <button class="pri">${_("Logga in")}</button></form>
    <div class="links"><a href="#" data-auth="register">${_("Skapa konto")}</a><a href="#" data-auth="forgot">${_("Glömt lösenord?")}</a></div>${langPick}</div>`;
}
