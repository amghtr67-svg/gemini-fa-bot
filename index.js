const TelegramBot = require("node-telegram-bot-api");

const token = process.env.BOT_TOKEN;
if (!token) {
  console.log("BOT_TOKEN تنظیم نشده است!");
  process.exit(1);
}

const bot = new TelegramBot(token, { polling: true });

bot.on("message", (msg) => {
  const chatId = msg.chat.id;
  const text = (msg.text || "").trim();

  if (text === "/start") {
    bot.sendMessage(chatId, "سلام! ربات روی سرور Altare روشن است.");
    return;
  }

  bot.sendMessage(chatId, `پیام شما دریافت شد:\n${text}`);
});
