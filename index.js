const TelegramBot = require("node-telegram-bot-api");

const BOT_TOKEN = process.env.BOT_TOKEN;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";

if (!BOT_TOKEN) {
  console.error("BOT_TOKEN تنظیم نشده است.");
  process.exit(1);
}

const bot = new TelegramBot(BOT_TOKEN, { polling: true });
const histories = new Map();

async function askGemini(chatId, userText) {
  if (!GEMINI_API_KEY) {
    return "کلید GEMINI_API_KEY هنوز در تنظیمات سرور تنظیم نشده است.";
  }

  const prev = histories.get(chatId) || [];
  const contents = [
    ...prev,
    { role: "user", parts: [{ text: userText }] }
  ].slice(-12);

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`;

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: "تو یک دستیار هوشمند فارسی‌زبان در تلگرام هستی. کوتاه، دقیق و مفید پاسخ بده." }]
      },
      contents
    })
  });

  const data = await res.json();
  if (!res.ok) {
    const msg = data?.error?.message || "خطا در ارتباط با Gemini API";
    throw new Error(msg);
  }

  const reply =
    data?.candidates?.[0]?.content?.parts
      ?.map((p) => p.text)
      .filter(Boolean)
      .join("\n") || "پاسخی دریافت نشد.";

  histories.set(chatId, [
    ...contents,
    { role: "model", parts: [{ text: reply }] }
  ]);

  return reply;
}

bot.onText(/\/start/, (msg) => {
  histories.delete(msg.chat.id);
  bot.sendMessage(
    msg.chat.id,
    "سلام! ربات روی سرور Altare روشن است و به جمینای وصل شده. سوالت را بپرس؛ برای پاک کردن تاریخچه /clear بزن."
  );
});

bot.onText(/\/clear/, (msg) => {
  histories.delete(msg.chat.id);
  bot.sendMessage(msg.chat.id, "تاریخچه این گفتگو پاک شد.");
});

bot.on("message", async (msg) => {
  if (!msg.text || msg.text.startsWith("/")) return;

  const chatId = msg.chat.id;
  try {
    await bot.sendChatAction(chatId, "typing");
    const reply = await askGemini(chatId, msg.text);

    for (let i = 0; i < reply.length; i += 3800) {
      await bot.sendMessage(chatId, reply.slice(i, i + 3800));
    }
  } catch (err) {
    console.error("Gemini error:", err.message);
    await bot.sendMessage(chatId, `خطا در گرفتن پاسخ: ${err.message}`);
  }
});

console.log("Bot started...");
