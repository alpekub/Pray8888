function isRestrictedRegion(country,phone){
  const c=String(country||'').normalize('NFKC').toLowerCase().replace(/🇷🇺/gu,'').replace(/[\s\u200b-\u200f\u2060\ufeff]+/gu,' ').trim();
  const p=String(phone||'').replace(/[^\d]/g,'');
  return /^(?:ru|rus|рф|россия|российская федерация|russia|russian federation|russland)(?:\s|$)/iu.test(c)||/^(?:00)?7/.test(p);
}
const {isIP}=require('node:net');
async function checkNetwork(req){
  const token=process.env.IPINFO_TOKEN;
  if(!token)return {checked:false,blocked:false};
  const ip=String(req.headers['x-vercel-forwarded-for']||req.headers['x-forwarded-for']||'').split(',')[0].trim();
  if(!isIP(ip))return {checked:false,blocked:false};
  try{
    const host=isIP(ip)===6?'https://v6.ipinfo.io':'https://ipinfo.io';
    const r=await fetch(host+'/'+encodeURIComponent(ip)+'/privacy',{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(4000)});
    if(!r.ok)return {checked:false,blocked:false};
    const p=await r.json();
    if(!['vpn','proxy','tor'].every(k=>typeof p[k]==='boolean'))return {checked:false,blocked:false};
    return {checked:true,blocked:!!(p.vpn||p.proxy||p.tor)};
  }catch(_){return {checked:false,blocked:false};}
}
module.exports = async function handler(req, res) {
  if(req.method==='GET'){
    res.setHeader('Cache-Control','no-store');
    return res.status(200).json(await checkNetwork(req));
  }
  if(req.method==='POST'){
    const network=await checkNetwork(req);
    if(network.blocked)return res.status(403).json({ok:false,error:'NETWORK_RESTRICTED'});
    if(!network.checked)return res.status(503).json({ok:false,error:'NETWORK_CHECK_UNAVAILABLE'});
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const BOT_TOKEN     = process.env.BOT_TOKEN;
  const ADMIN_CHAT_ID = process.env.ADMIN_CHAT_ID;

  if (!BOT_TOKEN || !ADMIN_CHAT_ID) {
    return res.status(500).json({ ok: false, error: 'Server misconfigured' });
  }

  const { name, country, phone, telegram_id, username, telegram_first_name, telegram_last_name } = req.body || {};

  if (!name || !country || !phone) {
    return res.status(400).json({ ok: false, error: 'Missing required fields' });
  }

  if (!telegram_id) {
    return res.status(400).json({ ok: false, error: 'telegram_id is required' });
  }

  if (isRestrictedRegion(country,phone)) return res.status(403).json({ok:false,error:'REGION_RESTRICTED'});

  const tgName     = [telegram_first_name, telegram_last_name].filter(Boolean).join(' ') || '—';
  const tgUsername = username ? `@${username}` : '—';

  const text =
    `🚨 <b>Новая заявка в Step of Faith</b>\n\n` +
    `👤 <b>Имя:</b> ${esc(name)}\n` +
    `🌍 <b>Страна:</b> ${esc(country)}\n` +
    `📱 <b>Телефон:</b> ${esc(phone)}\n\n` +
    `🆔 <b>Telegram ID:</b> ${telegram_id}\n` +
    `🔗 <b>Username:</b> ${esc(tgUsername)}\n` +
    `📌 <b>Telegram имя:</b> ${esc(tgName)}`;

  try {
    const tgRes = await tgCall(BOT_TOKEN, 'sendMessage', {
      chat_id: ADMIN_CHAT_ID,
      text,
      parse_mode: 'HTML',
      reply_markup: {
        inline_keyboard: [[
          { text: '✅ Одобрить',  callback_data: `approve_${telegram_id}` },
          { text: '❌ Отклонить', callback_data: `decline_${telegram_id}` }
        ]]
      }
    });

    if (!tgRes.ok) {
      console.error('Telegram sendMessage failed:', JSON.stringify(tgRes));
      return res.status(502).json({ ok: false, error: 'Failed to notify admin' });
    }

    return res.status(200).json({ ok: true });
  } catch (e) {
    console.error('submit error:', e);
    return res.status(500).json({ ok: false, error: 'Internal server error' });
  }
};

async function tgCall(token, method, body) {
  const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  return r.json();
}

function esc(s) {
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}
