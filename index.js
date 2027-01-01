const TelegramBot = require("node-telegram-bot-api");

const BOT_TOKEN = process.env.BOT_TOKEN;
const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY;
const MODEL = process.env.OPENROUTER_MODEL || "openrouter/free";

if (!BOT_TOKEN) {
  console.error("BOT_TOKEN تنظیم نشده است.");
  process.exit(1);
}

const bot = new TelegramBot(BOT_TOKEN, { polling: true });
const histories = new Map();

async function askOpenRouter(chatId, userText) {
  if (!OPENROUTER_API_KEY) {
    return "کلید OPENROUTER_API_KEY در تنظیمات سرور تنظیم نشده است.";
  }

  const prev = histories.get(chatId) || [];
  const messages = [
    { role: "system", content: "دستیار فارسی‌زبان در تلگرام هستی. کوتاه، دقیق و مفید پاسخ بده." },
    ...prev,
    { role: "user", content: userText },
  ].slice(-13);

  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${OPENROUTER_API_KEY}`,
    },
    body: JSON.stringify({ model: MODEL, messages }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`HTTP ${res.status}: ${errText}`);
  }

  const data = await res.json();
  const reply = data?.choices?.[0]?.message?.content?.trim() || "پاسخی دریافت نشد.";

  histories.set(chatId, [...prev, { role: "user", content: userText }, { role: "assistant", content: reply }].slice(-12));
  return reply;
}

bot.on("message", async (msg) => {
  if (!msg.text || msg.text.startsWith("/")) return;
  const chatId = msg.chat.id;
  try {
    await bot.sendChatAction(chatId, "typing");
    const reply = await askOpenRouter(chatId, msg.text);
    await bot.sendMessage(chatId, reply);
  } catch (err) {
    await bot.sendMessage(chatId, `خطا در گرفتن پاسخ: ${err.message}`);
  }
});
