import { PROFILE } from "./profile.js";

export class App {
  static page = {
    getProfile: () => ({ ...PROFILE, rules: [...PROFILE.rules] }),
  };
  static render() {
    document.querySelector("#version").textContent = `Bulk Data ${PROFILE.bulkDataVersion}`;
    document.querySelector("#rules").replaceChildren(...PROFILE.rules.map((rule) => {
      const item = document.createElement("li");
      item.textContent = rule;
      return item;
    }));
    document.querySelector("#testing").textContent = PROFILE.testing;
  }
}
if (typeof document !== "undefined") App.render();
