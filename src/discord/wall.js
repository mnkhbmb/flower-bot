// Мэндчилгээний хана — дэлгэцэнд гарсан мэндчилгээ бүрийг Discord-д мэдэгдэж, "Устгах" товч өгнө.
// AI итгэлгүй байсан мэндчилгээг "Гаргах / Татгалзах" товчтой явуулна (ажилтан шийднэ).
import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { client } from './client.js';
import { setWallStatus, getWallPost } from '../services/wall.js';

const quote = p => `“${p.message}”${p.name ? ` — ${p.name}` : ''}`;

function buttons(post) {
  const row = new ActionRowBuilder();
  if (post.status === 'pending') {
    row.addComponents(
      new ButtonBuilder().setCustomId(`wall_show:${post.id}`).setLabel('Гаргах').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`wall_reject:${post.id}`).setLabel('Татгалзах').setStyle(ButtonStyle.Danger),
    );
  } else {
    row.addComponents(
      new ButtonBuilder().setCustomId(`wall_hide:${post.id}`).setLabel('Устгах').setStyle(ButtonStyle.Danger),
    );
  }
  return [row];
}

function content(post, note = '') {
  const head = {
    shown: '🖥️ Хананд гарлаа',
    pending: '⏳ Шалгах хэрэгтэй (дэлгэцэнд гараагүй)',
    hidden: '🗑️ Устгасан',
    rejected: '🚫 Татгалзсан',
  }[post.status] || post.status;
  return `${head}\n${quote(post)}${note ? `\n${note}` : ''}`;
}

export async function notifyWallPost(post, reason = '') {
  const id = process.env.DISCORD_WALL_CHANNEL_ID;
  if (!id) {
    if (post.status === 'pending') console.error('DISCORD_WALL_CHANNEL_ID тохируулаагүй — шалгах мэндчилгээ хэнд ч очсонгүй:', post.id);
    return;
  }
  const channel = await client.channels.fetch(id);
  await channel.send({ content: content(post, reason ? `ℹ️ ${reason}` : ''), components: buttons(post), allowedMentions: { parse: [] } });
}

export async function handleWallInteraction(interaction) {
  if (!interaction.isButton()) return false;
  const m = /^wall_(show|hide|reject):(.+)$/.exec(interaction.customId);
  if (!m) return false;

  await interaction.deferUpdate();
  try {
    await applyWallButton(interaction, m);
  } catch (err) {
    console.error('Хана товч алдаа:', err.message);
    await interaction.followUp({ content: '⚠️ Алдаа гарлаа. Дахин оролдоно уу.', ephemeral: true }).catch(() => {});
  }
  return true;
}

async function applyWallButton(interaction, m) {
  const status = { show: 'shown', hide: 'hidden', reject: 'rejected' }[m[1]];
  const r = await setWallStatus(m[2], status);
  const who = interaction.member?.displayName || interaction.user.username;

  if (!r.ok) {
    await interaction.followUp({ content: '⚠️ Энэ мэндчилгээ олдсонгүй.', ephemeral: true });
    return;
  }
  const note = `${who}${r.sheetsError ? ' · ⚠️ Sheets-д хадгалж чадсангүй (сервер дахин асахад өмнөх төлөвтөө буцаж магадгүй)' : ''}`;
  const post = getWallPost(m[2]) || r.post;
  await interaction.editReply({
    content: content(post, note),
    // Sheets-д хадгалагдаагүй бол товчийг үлдээнэ (дахин дарж болно)
    components: status === 'shown' || r.sheetsError ? buttons(post) : [],
    allowedMentions: { parse: [] },
  });
}
