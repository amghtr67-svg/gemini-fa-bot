const TelegramBot = require("node-telegram-bot-api");

const BOT_TOKEN = process.env.BOT_TOKEN;
const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY;
const DEFAULT_MODEL = process.env.OPENROUTER_MODEL || "openrouter/free";

if (!BOT_TOKEN) {
  console.error("BOT_TOKEN تنظیم نشده است.");
  process.exit(1);
}

const bot = new TelegramBot(BOT_TOKEN, { polling: true });
const histories = new Map();
const userModes = new Map();
const userModels = new Map();
const lastMessageTime = new Map();

const PRESET_MODELS = {
  auto: "openrouter/free",
  vision: "qwen/qwen2.5-vl-72b-instruct:free",
  coder: "qwen/qwen3-coder:free",
};

const MODES = {
  assistant: "دستیار فارسی‌زبان در تلگرام هستی. دقیق، منظم و مفید پاسخ بده.",
  coder: "مهندس نرم‌افزار ارشد هستی. کد تمیز، کوتاه و قابل اجرا بده و باگ‌ها را دقیق توضیح بده.",
  short: "خیلی کوتاه، مستقیم و خلاصه جواب بده.",
  teacher: "معلم صبور هستی. مفاهیم را قدم‌به‌قدم و با مثال ساده توضیح بده.",
};

const MAIN_KEYBOARD = {
  reply_markup: {
    keyboard: [
      ["🧠 حالت: دستیار", "💻 حالت: کدنویسی"],
      ["⚡ حالت: کوتاه", "📚 حالت: معلم"],
      ["🧹 پاک کردن حافظه", "ℹ️ وضعیت ربات"],
    ],
    resize_keyboard: true,
  },
};

function getKey(chatId) {
  return String(chatId);
}

function getHistory(chatId) {
  const k = getKey(chatId);
  if (!histories.has(k)) histories.set(k, []);
  return histories.get(k);
}

function isSpam(chatId) {
  const k = getKey(chatId);
  const now = Date.now();
  const prev = lastMessageTime.get(k) || 0;
  lastMessageTime.set(k, now);
  return now - prev < 1500;
}

async function sendLongMessage(chatId, text, extra = {}) {
  const limit = 3800;
  for (let i = 0; i < text.length; i += limit) {
    const chunk = text.slice(i, i + limit);
    await bot.sendMessage(chatId, chunk, i === 0 ? extra : {});
  }
}

async function getTelegramPhotoDataUrl(fileId) {
  const fileLink = await bot.getFileLink(fileId);
  const res = await fetch(fileLink);
  if (!res.ok) throw new Error(`امکان دانلود عکس وجود نداشت (${res.status})`);
  const buf = Buffer.from(await res.arrayBuffer()).toString("base64");
  const mime = res.headers.get("content-type") || "image/jpeg";
  return `data:${mime};base64,${buf}`;
}

async function callOpenRouterRaw({ model, messages, temperature = 0.7 }) {
  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${OPENROUTER_API_KEY}`,
      "HTTP-Referer": "https://github.com/amghtr67-svg/gemini-fa-bot",
      "X-Title": "Persian Telegram Bot",
    },
    body: JSON.stringify({ model, messages, temperature }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`HTTP ${res.status}: ${errText.slice(0, 300)}`);
  }

  const data = await res.json();
  return data?.choices?.[0]?.message?.content?.trim() || "پاسخی دریافت نشد.";
}

async function askOpenRouter(chatId, userText, imageDataUrl = null, customSystemPrompt = null) {
  if (!OPENROUTER_API_KEY) {
    return { reply: "کلید OPENROUTER_API_KEY در تنظیمات سرور تنظیم نشده است.", model: DEFAULT_MODEL };
  }

  const k = getKey(chatId);
  const modeKey = userModes.get(k) || "assistant";
  const preferredModel = userModels.get(k) || (imageDataUrl ? PRESET_MODELS.vision : DEFAULT_MODEL);
  const prev = getHistory(chatId);

  const userContent = imageDataUrl
    ? [
        { type: "text", text: userText || "محتوای این عکس را توضیح بده و اگر خطایی در آن هست بگو." },
        { type: "image_url", image_url: { url: imageDataUrl } },
      ]
    : userText;

  const messages = [
    { role: "system", content: customSystemPrompt || MODES[modeKey] || MODES.assistant },
    ...prev,
    { role: "user", content: userContent },
  ].slice(-17);

  let usedModel = preferredModel;
  let reply;

  try {
    reply = await callOpenRouterRaw({ model: usedModel, messages });
  } catch (err) {
    const msg = String(err.message || "");
    if (usedModel !== DEFAULT_MODEL && (msg.includes("404") || msg.includes("429"))) {
      usedModel = DEFAULT_MODEL;
      reply = await callOpenRouterRaw({ model: usedModel, messages });
    } else {
      throw err;
    }
  }

  const historyText = imageDataUrl ? `[عکس] ${userText || "تحلیل عکس"}` : userText;
  histories.set(
    k,
    [...prev, { role: "user", content: historyText }, { role: "assistant", content: reply }].slice(-16)
  );

  return { reply, model: usedModel };
}

function modelKeyboard() {
  return {
    reply_markup: {
      inline_keyboard: [
        [
          { text: "🔄 Auto", callback_data: "model:auto" },
          { text: "👁 Vision", callback_data: "model:vision" },
          { text: "💻 Coder", callback_data: "model:coder" },
        ],
      ],
    },
  };
}

bot.onText(/\/start/, async (msg) => {
  await bot.sendMessage(
    msg.chat.id,
    "سلام! ربات دستیار هوشمند آماده است.\nمی‌تونی متن، عکس یا فایل متنی بفرستی.\n\nدستورها:\n/models - انتخاب مدل\n/model نام_مدل - تنظیم دستی مدل\n/tr متن - ترجمه سریع\n/reset - پاک کردن حافظه و مدل",
    MAIN_KEYBOARD
  );
});

bot.onText(/\/models/, async (msg) => {
  await bot.sendMessage(
    msg.chat.id,
    `مدل‌های آماده:\n• auto: ${PRESET_MODELS.auto}\n• vision: ${PRESET_MODELS.vision}\n• coder: ${PRESET_MODELS.coder}`,
    modelKeyboard()
  );
});

bot.onText(/\/model (.+)/, async (msg, match) => {
  const input = match[1].trim();
  const chosen = PRESET_MODELS[input] || input;
  userModels.set(getKey(msg.chat.id), chosen);
  await bot.sendMessage(msg.chat.id, `مدل فعال تغییر کرد به:\n${chosen}`, MAIN_KEYBOARD);
});

bot.onText(/\/tr (.+)/s, async (msg, match) => {
  const chatId = msg.chat.id;
  const targetText = match[1].trim();
  try {
    await bot.sendChatAction(chatId, "typing");
    const { reply } = await askOpenRouter(
      chatId,
      targetText,
      null,
      "متن زیر را ترجمه کن. اگر فارسی بود به انگلیسی روان و اگر زبان دیگری بود به فارسی روان ترجمه کن."
    );
    await sendLongMessage(chatId, reply, MAIN_KEYBOARD);
  } catch (err) {
    await bot.sendMessage(chatId, `خطا در ترجمه: ${err.message}`, MAIN_KEYBOARD);
  }
});

bot.onText(/\/reset/, async (msg) => {
  const k = getKey(msg.chat.id);
  histories.delete(k);
  userModels.delete(k);
  await bot.sendMessage(msg.chat.id, "حافظه پاک شد و مدل به حالت پیش‌فرض برگشت.", MAIN_KEYBOARD);
});

bot.on("callback_query", async (query) => {
  const data = query.data || "";
  const chatId = query.message?.chat?.id;
  if (!chatId) return;

  if (data.startsWith("model:")) {
    const key = data.split(":")[1];
    const chosen = PRESET_MODELS[key] || DEFAULT_MODEL;
    userModels.set(getKey(chatId), chosen);
    await bot.answerCallbackQuery(query.id, { text: `مدل روی ${key} رفت` });
    await bot.sendMessage(chatId, `مدل فعال شد:\n${chosen}`, MAIN_KEYBOARD);
  }
});

bot.on("message", async (msg) => {
  const chatId = msg.chat.id;
  const k = getKey(chatId);

  if (isSpam(chatId)) return;

  if (msg.photo?.length) {
    try {
      await bot.sendChatAction(chatId, "typing");
      const imageDataUrl = await getTelegramPhotoDataUrl(msg.photo[msg.photo.length - 1].file_id);
      const caption = (msg.caption || "").trim();
      const { reply, model } = await askOpenRouter(chatId, caption, imageDataUrl);
      await sendLongMessage(chatId, `${reply}\n\n(مدل: ${model})`, MAIN_KEYBOARD);
    } catch (err) {
      await bot.sendMessage(chatId, `خطا در تحلیل عکس: ${err.message}`, MAIN_KEYBOARD);
    }
    return;
  }

  if (msg.document) {
    const doc = msg.document;
    const allowedExt = /\.(txt|md|json|js|ts|py|html|css|csv|log|yml|yaml)$/i;
    if (!allowedExt.test(doc.file_name || "") || (doc.file_size || 0) > 200 * 1024) {
      return bot.sendMessage(chatId, "فقط فایل‌های متنی/کد زیر ۲۰۰ کیلوبایت پشتیبانی می‌شوند.", MAIN_KEYBOARD);
    }
    try {
      await bot.sendChatAction(chatId, "typing");
      const link = await bot.getFileLink(doc.file_id);
      const res = await fetch(link);
      const content = (await res.text()).slice(0, 12000);
      const prompt = `${msg.caption || "این فایل را بررسی و خلاصه کن."}\n\nنام فایل: ${doc.file_name}\n\`\`\`\n${content}\n\`\`\``;
      const { reply } = await askOpenRouter(chatId, prompt);
      await sendLongMessage(chatId, reply, MAIN_KEYBOARD);
    } catch (err) {
      await bot.sendMessage(chatId, `خطا در خواندن فایل: ${err.message}`, MAIN_KEYBOARD);
    }
    return;
  }

  if (!msg.text) return;
  const text = msg.text.trim();
  if (text.startsWith("/")) return;

  if (text === "🧠 حالت: دستیار") {
    userModes.set(k, "assistant");
    return bot.sendMessage(chatId, "حالت روی «دستیار» تنظیم شد.", MAIN_KEYBOARD);
  }
  if (text === "💻 حالت: کدنویسی") {
    userModes.set(k, "coder");
    return bot.sendMessage(chatId, "حالت روی «کدنویسی» تنظیم شد.", MAIN_KEYBOARD);
  }
  if (text === "⚡ حالت: کوتاه") {
    userModes.set(k, "short");
    return bot.sendMessage(chatId, "حالت روی «کوتاه» تنظیم شد.", MAIN_KEYBOARD);
  }
  if (text === "📚 حالت: معلم") {
    userModes.set(k, "teacher");
    return bot.sendMessage(chatId, "حالت روی «معلم» تنظیم شد.", MAIN_KEYBOARD);
  }
  if (text === "🧹 پاک کردن حافظه") {
    histories.delete(k);
    return bot.sendMessage(chatId, "حافظه گفتگو پاک شد.", MAIN_KEYBOARD);
  }
  if (text === "ℹ️ وضعیت ربات") {
    const mode = userModes.get(k) || "assistant";
    const model = userModels.get(k) || DEFAULT_MODEL;
    const count = getHistory(chatId).length;
    return bot.sendMessage(
      chatId,
      `مدل: ${model}\nحالت: ${mode}\nتعداد پیام‌های حافظه: ${count}`,
      MAIN_KEYBOARD
    );
  }

  try {
    await bot.sendChatAction(chatId, "typing");
    const { reply } = await askOpenRouter(chatId, text);
    await sendLongMessage(chatId, reply, MAIN_KEYBOARD);
  } catch (err) {
    await bot.sendMessage(chatId, `خطا در گرفتن پاسخ: ${err.message}`, MAIN_KEYBOARD);
  }
});
