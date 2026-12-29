// npm run telegram: muestra el número de chat y manda un aviso de prueba.
import { config } from './config.js';
import { llamar } from './telegram.js';

if (!config.tgToken) {
  console.log('Falta TELEGRAM_TOKEN en el archivo .env. Lo da @BotFather en Telegram, con el comando /newbot.');
  process.exit(1);
}
try {
  if (config.tgChat) {
    await llamar('sendMessage', { chat_id: config.tgChat, text: `Listo: los avisos de ${config.tienda} llegan acá.` });
    console.log('Aviso de prueba enviado. Fijate en Telegram.');
  } else {
    const chats = new Map();
    for (const u of await llamar('getUpdates')) {
      const c = (u.message ?? u.my_chat_member)?.chat;
      if (c) chats.set(c.id, c.title ?? c.first_name ?? '');
    }
    if (!chats.size) console.log('El bot todavía no recibió mensajes. Abrilo en Telegram, tocá Iniciar, escribile "hola" y volvé a correr este comando.');
    for (const [id, nombre] of chats) console.log(`Chat de ${nombre}. Agregá esta línea al .env y volvé a correr el comando:\nTELEGRAM_CHAT=${id}`);
  }
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
