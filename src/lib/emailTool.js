import emailjs from "@emailjs/browser";

const EMAIL_CONFIG_KEY = "webllm_email_tool_v1";
let initializedPublicKey = null;

export function loadEmailConfig() {
  try {
    return JSON.parse(localStorage.getItem(EMAIL_CONFIG_KEY)) || {};
  } catch {
    return {};
  }
}

export function saveEmailConfig(config) {
  localStorage.setItem(EMAIL_CONFIG_KEY, JSON.stringify(config));
}

export function clearEmailConfig() {
  localStorage.removeItem(EMAIL_CONFIG_KEY);
  initializedPublicKey = null;
}

export function initEmailJS(publicKey) {
  if (!publicKey) throw new Error("EmailJS public key is missing.");

  if (initializedPublicKey !== publicKey) {
    emailjs.init({ publicKey });
    initializedPublicKey = publicKey;
  }
}

export async function sendEmailWithConfig({
  serviceId,
  templateId,
  publicKey,
  templateParams,
}) {
  if (!serviceId || !templateId || !publicKey) {
    throw new Error("Service ID, Template ID, and Public Key are required.");
  }

  saveEmailConfig({ serviceId, templateId, publicKey });
  initEmailJS(publicKey);

  return emailjs.send(serviceId, templateId, templateParams);
}