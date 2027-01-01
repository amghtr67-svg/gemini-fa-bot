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

async function sendLongMessage(chatId, text, extra = {}) {
  const limit = 3800;
  for (let i = 0; i < text.length; i += limit) {
    const chunk = text.slice(i, i + limit);
    await bot.sendMessage(chatId, chunk, i === 0 ? extra : {});
  }
}

async function askOpenRouter(chatId, userText) {
  if (!OPENROUTER_API_KEY) {
    return "کلید OPENROUTER_API_KEY در تنظیمات سرور تنظیم نشده است.";
  }

  const k = getKey(chatId);
  const modeKey = userModes.get(k) || "assistant";
  const model = userModels.get(k) || DEFAULT_MODEL;
  const prev = getHistory(chatId);

  const messages = [
    { role: "system", content: MODES[modeKey] || MODES.assistant },
    ...prev,
    { role: "user", content: userText },
  ].slice(-21);

  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${OPENROUTER_API_KEY}`,
      "HTTP-Referer": "https://github.com/amghtr67-svg/gemini-fa-bot",
      "X-Title": "Persian Telegram Bot",
    },
    body: JSON.stringify({
      model,
      messages,
      temperature: 0.7,
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`HTTP ${res.status}: ${errText.slice(0, 300)}`);
  }

  const data = await res.json();
  const reply = data?.choices?.[0]?.message?.content?.trim() || "پاسخی دریافت نشد.";

  const nextHistory = [
    ...prev,
    { role: "user", content: userText },
    { role: "assistant", content: reply },
  ].slice(-20);
  histories.set(k, nextHistory);

  return reply;
}

bot.onText(/\/start/, async (msg) => {
  await sendLongMessage(
    msg.chat.id,
    "سلام! ربات دستیار هوشمند آماده است.\nاز دکمه‌های پایین برای تغییر نقش یا پاک کردن حافظه استفاده کن.",
    MAIN_KEYBOARD
  );
});

bot.onText(/\/reset/, async (msg) => {
  histories.delete(getKey(msg.chat.id));
  await bot.sendMessage(msg.chat.id, "حافظه گفتگو پاک شد.", MAIN_KEYBOARD);
});

bot.onText(/\/model (.+)/, async (msg, match) => {
  const modelName = match[1].trim();
  userModels.set(getKey(msg.chat.id), modelName);
  await bot.sendMessage(msg.chat.id, `مدل فعال شما تغییر کرد به:\n${modelName}`, MAIN_KEYBOARD);
});

bot.on("message", async (msg) => {
  if (!msg.text) return;
  const text = msg.text.trim();
  if (text.startsWith("/")) return;

  const chatId = msg.chat.id;
  const k = getKey(chatId);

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
    const reply = await askOpenRouter(chatId, text);
    await sendLongMessage(chatId, reply, MAIN_KEYBOARD);
  } catch (err) {
    await bot.sendMessage(chatId, `خطا در گرفتن پاسخ: ${err.message}`, MAIN_KEYBOARD);
  }
});
