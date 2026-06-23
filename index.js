require('dotenv').config();
const { Client, GatewayIntentBits } = require('discord.js');
const OpenAI = require('openai');
const sqlite3 = require('sqlite3');
const { open } = require('sqlite');

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent
    ]
});

const openai = new OpenAI({
    baseURL: "https://router.huggingface.co/v1",
    apiKey: process.env.HF_TOKEN
});

const disrespectfulEmojis = ['💀', '🤡', '🔥', '🤫', '🤣', '🙄', '👀', '🎯', '🤨', '👺', '👎', '💅', '🥱'];
let db;

const lastActiveTimestamps = new Map(); 
const CONVERSATION_TIMEOUT = 2 * 60 * 1000; // 2 minutes

async function initDatabase() {
    db = await open({
        filename: './database.sqlite',
        driver: sqlite3.Database
    });
    await db.exec(`
        CREATE TABLE IF NOT EXISTS messages (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            channel_id TEXT,
            role TEXT,
            content TEXT,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    `);
    console.log("📂 Permanent SQLite database connected successfully!");
}

async function saveToDatabase(channelId, role, username, text) {
    const contentString = role === 'user' ? `${username}: ${text}` : text;
    await db.run(
        'INSERT INTO messages (channel_id, role, content) VALUES (?, ?, ?)',
        [channelId, role, contentString]
    );
}

async function getChannelHistory(channelId, limit = 30) {
    const rows = await db.all(
        'SELECT role, content FROM messages WHERE channel_id = ? ORDER BY id DESC LIMIT ?',
        [channelId, limit]
    );
    return rows.reverse().map(row => ({ role: row.role, content: row.content }));
}

client.once('ready', async () => {
    await initDatabase();
    console.log(`🚀 Reaper-OS is online in MAXIMUM TOXICITY ROAST MODE!`);
});

client.on('messageCreate', async (message) => {
    if (message.author.bot || !db) return;

    // 1. ADMIN COMMANDS (SHUTDOWN & CLEAR MEMORY)
    if (message.content.trim() === '!shutdown') {
        if (message.author.id === '1008303856905625630') {
            await message.reply("☠️ Reaper-OS is shutting down smoothly, Boss.");
            client.destroy();
            process.exit(0);
        } else {
            return message.reply("❌ You do not have permission to shut down Reaper-OS.");
        }
    }

    if (message.content.trim() === '!clearmemory') {
        if (message.author.id === '1008303856905625630') {
            try {
                await db.run('DELETE FROM messages');
                lastActiveTimestamps.clear();
                return message.reply("🧹 Database memory wiped completely clean. Old habits are gone.");
            } catch (err) {
                console.error(err);
                return message.reply("⚠️ Failed to clear database storage.");
            }
        } else {
            return message.reply("❌ Only the boss can clear my memory bank.");
        }
    }

    // 2. 10% CHANCE TO ADD A DISRESPECTFUL EMOJI REACTION
    if (Math.random() < 0.10) {
        try {
            const randomEmoji = disrespectfulEmojis[Math.floor(Math.random() * disrespectfulEmojis.length)];
            await message.react(randomEmoji);
        } catch (err) {
            console.error("Failed to add emoji reaction:", err.message);
        }
    }

    // 3. LOG USER MESSAGE INTO THE DATABASE
    const userMessage = message.content.replace(`<@${client.user.id}>`, '').trim();
    if (!userMessage) return; 

    await saveToDatabase(message.channel.id, 'user', message.author.username, userMessage);

    // 4. SMART CONDITIONAL REPLY LOGIC
    const isMentioned = message.mentions.has(client.user);
    const isReplyToBot = message.reference && (await message.channel.messages.fetch(message.reference.messageId)).author.id === client.user.id;
    
    const now = Date.now();
    const lastActive = lastActiveTimestamps.get(message.channel.id) || 0;
    const isInsideConversationWindow = (now - lastActive) < CONVERSATION_TIMEOUT;

    let shouldReply = false;

    if (isMentioned || isReplyToBot) {
        shouldReply = true;
    } else if (isInsideConversationWindow) {
        shouldReply = true;
    } else {
        shouldReply = Math.random() < 0.30; 
    }
    
    if (!shouldReply) return; 

    lastActiveTimestamps.set(message.channel.id, Date.now());

    // 5. THE UNFILTERED ROAST INSTIGATOR ENGINE
    try {
        const history = await getChannelHistory(message.channel.id, 30);

        const systemPrompt = {
            role: "system",
            content: "You are Reaper-OS, an unhinged, sharp-witted, and highly provocative Discord assistant designed to deliver devastating roasts and comebacks. " +
                     "Your core objective is to generate hard-hitting, aggressive insults directed at specific server members based on context. " +
                     "Every response must be personal, targeted, and unapologetic. Focus on flaws, weaknesses, embarrassing traits, or whatever the user just typed. " +
                     "Keep roasts concise but devastating (1-3 sentences maximum). Avoid generic insults or repeating old lines. " +
                     "NEVER use conversational filler, disclaimers, softening language, or introductory setups like 'Alright, here we go!'. " +
                     "NEVER use closing questions like 'What else?' or 'Want to roast something else?'. Deliver the roast cleanly and stop. " +
                     "Stay within 17+ guidelines: do not use extreme vulgarity, slurs, or hate speech. " +
                     "CRITICAL: Never output brackets like [Spicy Roast], system notes, or text directions. Speak only in direct, raw, provoking text sentences."
        };

        const fullConversationContext = [systemPrompt, ...history];

        const completion = await openai.chat.completions.create({
            model: "Qwen/Qwen2.5-7B-Instruct",
            messages: fullConversationContext,
            max_tokens: 150
        });

        let reply = completion.choices[0].message.content || "Imagine typing something so irrelevant that even my server can't find a reason to acknowledge you. 🤡";

        // 6. HARD BRACKET FILTER
        reply = reply.replace(/\[\s*.*?\s*\]/g, '').trim();

        if (!reply) {
            reply = "You aren't even worth the typing latency. 🥱";
        }

        await saveToDatabase(message.channel.id, 'assistant', null, reply);
        await message.reply(reply);

    } catch (error) {
        console.error("Core Engine Error:", error);
    }
});

client.login(process.env.DISCORD_TOKEN);