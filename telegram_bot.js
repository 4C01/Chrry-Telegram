const TelegramBot = require('node-telegram-bot-api');
const fs = require('fs');
const path = require('path');

// Load configuration
let config;
const configPath = './config.json';

if (!fs.existsSync(configPath)) {
    console.log('Config file not found! Creating a template...');
    const defaultConfig = {
        telegram: {
            botToken: "YOUR_TELEGRAM_BOT_TOKEN_HERE",
            apiUrl: "https://api.telegram.org/bot",
            webhookUrl: null
        },
        chrryServer: {
            baseUrl: "http://localhost:5000",
            apiKey: "YOUR_CHRRY_SERVER_API_KEY_HERE"
        },
        commands: {
            start: "/start - 初始化聊天会话",
            newchat: "/newchat - 创建新聊天会话",
            history: "/history - 查看聊天历史",
            list: "/list - 列出所有聊天会话"
        }
    };
    
    fs.writeFileSync(configPath, JSON.stringify(defaultConfig, null, 2));
    console.log('Template config.json created. Please fill in your credentials and restart the bot.');
    process.exit(1); // Exit the process for user to configure
}

try {
    config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
} catch (error) {
    console.error('Error reading config file:', error.message);
    process.exit(1);
}

// Validate configuration
if (!config.telegram.botToken || config.telegram.botToken === 'YOUR_TELEGRAM_BOT_TOKEN_HERE') {
    console.error('Please set your Telegram bot token in config.json');
    process.exit(1);
}

if (!config.chrryServer.apiKey || config.chrryServer.apiKey === 'YOUR_CHRRY_SERVER_API_KEY_HERE') {
    console.error('Please set your Chrry Server API key in config.json');
    process.exit(1);
}

// Initialize Telegram Bot
const bot = new TelegramBot(config.telegram.botToken, { polling: true });

console.log('Telegram bot is starting...');
console.log('Please make sure your Chrry server is running at:', config.chrryServer.baseUrl);

// Store active sessions for each user
const userSessions = new Map();

// Helper function to make API requests to Chrry server
async function makeChrryRequest(endpoint, method = 'GET', data = null) {
    const options = {
        method,
        headers: {
            'X-API-Key': config.chrryServer.apiKey,
            'Content-Type': 'application/json'
        }
    };

    if (data) {
        options.body = JSON.stringify(data);
    }

    try {
        const response = await fetch(`${config.chrryServer.baseUrl}${endpoint}`, options);
        const result = await response.json();
        
        if (!response.ok) {
            throw new Error(`API Error: ${result.cause || 'Unknown error'}`);
        }
        
        return result;
    } catch (error) {
        console.error('API request failed:', error.message);
        throw error;
    }
}

// Start command
bot.onText(/\/start/, async (msg) => {
    const chatId = msg.chat.id;
    
    try {
        await bot.sendMessage(chatId, `欢迎使用 Chrry AI 助手！\n\n可用命令：\n${config.commands.start}\n${config.commands.newchat}\n${config.commands.history}\n${config.commands.list}`);
    } catch (error) {
        console.error('Error sending start message:', error);
        await bot.sendMessage(chatId, '发生错误，请稍后重试。');
    }
});

// New chat command
bot.onText(/\/newchat/, async (msg) => {
    const chatId = msg.chat.id;
    
    try {
        // For simplicity, we'll ask user to provide AI model and prompt name
        await bot.sendMessage(chatId, '请提供AI模型名称和提示词名称来创建新会话，格式如：model_name|prompt_name');
    } catch (error) {
        console.error('Error handling newchat command:', error);
        await bot.sendMessage(chatId, '创建聊天会话时发生错误。');
    }
});

// Handle text messages for creating new chat
bot.on('message', async (msg) => {
    const chatId = msg.chat.id;
    const text = msg.text;

    // Skip if it's a command
    if (text.startsWith('/')) return;

    // If user is in the middle of creating a new chat session
    // We'll check if they sent the model|prompt format
    if (text.includes('|')) {
        const [aiModel, promptName] = text.split('|').map(part => part.trim());
        
        try {
            const response = await makeChrryRequest('/v1/create', 'POST', {
                ai: aiModel,
                prompt: promptName,
                name: `Chat_${Date.now()}`
            });
            
            if (response.uuid) {
                userSessions.set(chatId, response.uuid);
                await bot.sendMessage(chatId, `新聊天会话已创建，UUID: ${response.uuid}\n现在您可以发送消息开始聊天了。`);
            } else {
                throw new Error('Failed to create session');
            }
        } catch (error) {
            console.error('Error creating chat session:', error);
            await bot.sendMessage(chatId, `创建聊天会话失败: ${error.message}`);
        }
        
        return;
    }

    // Handle regular chat messages
    const sessionUuid = userSessions.get(chatId);
    
    if (!sessionUuid) {
        await bot.sendMessage(chatId, '请先创建一个聊天会话，使用 /newchat 命令。');
        return;
    }

    try {
        // Send user message to Chrry server
        const response = await makeChrryRequest('/v1/chat/send', 'POST', {
            uuid: sessionUuid,
            value: { content: text }  // Format according to the API spec
        });

        // Send response back to user
        await bot.sendMessage(chatId, `AI回复: ${JSON.stringify(response, null, 2)}`);
    } catch (error) {
        console.error('Error sending message:', error);
        await bot.sendMessage(chatId, `发送消息时发生错误: ${error.message}`);
    }
});

// List chat sessions command
bot.onText(/\/list/, async (msg) => {
    const chatId = msg.chat.id;
    
    try {
        const response = await makeChrryRequest('/v1/chat/list', 'GET');
        
        if (response && Object.keys(response).length > 0) {
            let message = '您的聊天会话列表：\n';
            for (const [uuid, session] of Object.entries(response)) {
                message += `\n• ${session.name || 'Unnamed'} (${uuid})\n  AI: ${session.ai || 'N/A'}\n  Prompt: ${session.prompt || 'N/A'}\n`;
            }
            await bot.sendMessage(chatId, message);
        } else {
            await bot.sendMessage(chatId, '您还没有任何聊天会话。');
        }
    } catch (error) {
        console.error('Error listing chat sessions:', error);
        await bot.sendMessage(chatId, `列出聊天会话时发生错误: ${error.message}`);
    }
});

// Get chat history command
bot.onText(/\/history/, async (msg) => {
    const chatId = msg.chat.id;
    const sessionUuid = userSessions.get(chatId);
    
    if (!sessionUuid) {
        await bot.sendMessage(chatId, '请先创建一个聊天会话，使用 /newchat 命令。');
        return;
    }

    try {
        const response = await makeChrryRequest(`/v1/history/get?uuid=${encodeURIComponent(sessionUuid)}`, 'GET');
        
        if (Array.isArray(response) && response.length > 0) {
            let message = `聊天历史 (最新 ${Math.min(5, response.length)} 条)：\n\n`;
            // Show last 5 messages
            const recentMessages = response.slice(-5);
            
            for (const messageObj of recentMessages) {
                const role = messageObj.role || 'unknown';
                const content = typeof messageObj.content === 'object' 
                    ? JSON.stringify(messageObj.content) 
                    : messageObj.content || 'N/A';
                    
                message += `[${role}] ${content}\n\n`;
            }
            
            await bot.sendMessage(chatId, message);
        } else {
            await bot.sendMessage(chatId, '当前会话没有聊天历史。');
        }
    } catch (error) {
        console.error('Error getting chat history:', error);
        await bot.sendMessage(chatId, `获取聊天历史时发生错误: ${error.message}`);
    }
});

console.log('Telegram bot is running. Press Ctrl+C to stop.');

// Graceful shutdown
process.once('SIGINT', () => {
    console.log('\nShutting down gracefully...');
    bot.stopPolling();
    process.exit(0);
});

process.once('SIGTERM', () => {
    console.log('\nShutting down gracefully...');
    bot.stopPolling();
    process.exit(0);
});