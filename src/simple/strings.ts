import type { SpecLang } from "../domain/citripio/text";

/** The same key as the simulator, so the language chosen in one is used in the other. */
const KEY = "agent-fsm-lang";

export function savedLang(): SpecLang {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === "es" || saved === "en") return saved;
  } catch {
    // Storage can be blocked: follow the browser.
  }
  return navigator.language.toLowerCase().startsWith("es") ? "es" : "en";
}

export function saveLang(lang: SpecLang) {
  try {
    localStorage.setItem(KEY, lang);
  } catch {
    // The choice lasts until the page is closed.
  }
}

export const STRINGS = {
  es: {
    other: "English", title: "¿Qué quieres lograr?", hint: "Cuéntalo como se lo dirías a una persona.",
    placeholder: "Por ejemplo: quiero organizar el cumpleaños de mi hija. Son 20 niños y no quiero gastar mucho.",
    talk: "Hablar", listening: "Te escucho. Toca para terminar", voiceNotice: "Tu navegador convierte la voz en texto y puede enviarla a su servicio.",
    noVoice: "Para hablar, usa el micrófono de tu teclado.",
    micBlocked: "No hay permiso para usar el micrófono. Puedes activarlo en los ajustes del navegador o escribir.",
    micFailed: "No pude escucharte. Prueba otra vez o escríbelo.",
    make: "Crear mi prompt", ready: "Tu prompt está listo", next: "Cópialo y pégalo en ChatGPT, Claude, Gemini o la IA que uses.",
    copy: "Copiar", copied: "Copiado. Ahora pégalo en tu IA.", copyFailed: "No se pudo copiar. Mantén presionado el texto para copiarlo.",
    edit: "Cambiar", again: "Empezar otro", secret: "Parece que hay una contraseña o una clave. Bórrala antes de compartir el texto.",
    install: "Instalar", ios: "Para instalarla: toca Compartir y luego «Agregar a inicio».",
  },
  en: {
    other: "Español", title: "What do you want to get done?", hint: "Say it the way you would tell a person.",
    placeholder: "For example: I want to plan my daughter's birthday. There are 20 kids and I don't want to spend much.",
    talk: "Talk", listening: "Listening. Tap to finish", voiceNotice: "Your browser turns your voice into text and may send it to its own service.",
    noVoice: "To talk, use the microphone on your keyboard.",
    micBlocked: "The microphone is not allowed. Turn it on in your browser settings, or type instead.",
    micFailed: "I couldn't hear you. Try again or type it.",
    make: "Create my prompt", ready: "Your prompt is ready", next: "Copy it and paste it into ChatGPT, Claude, Gemini or any AI you use.",
    copy: "Copy", copied: "Copied. Now paste it into your AI.", copyFailed: "It couldn't be copied. Press and hold the text to copy it.",
    edit: "Change it", again: "Start another", secret: "This looks like it has a password or a key. Delete it before you share the text.",
    install: "Install", ios: "To install it: tap Share, then “Add to Home Screen”.",
  },
} as const;
