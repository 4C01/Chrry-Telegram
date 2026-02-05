#!/usr/bin/env node

// Check if config.json exists and is properly configured
const fs = require('fs');
const path = require('path');

const configPath = './config.json';

console.log('Checking configuration...');

// Check if config file exists
if (!fs.existsSync(configPath)) {
    console.log('未找到配置文件！机器人将创建一个模板 config.json 文件。');
    console.log('请在文件创建后填入凭据并重新启动机器人。\n');
    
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
    console.log('Template config.json created successfully!');
    console.log('Please edit config.json with your credentials and run the bot again.');
    process.exit(1); // Exit after creating config
}

// Read and validate config
let config;
try {
    config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
} catch (error) {
    console.error('读取配置文件时出错:', error.message);
    console.log('请修复 config.json 文件并重新启动机器人。');
    process.exit(1);
}

// Validate required fields
const errors = [];

if (!config.telegram || !config.telegram.botToken) {
    errors.push('配置文件中缺少 telegram.botToken');
} else if (config.telegram.botToken === 'YOUR_TELEGRAM_BOT_TOKEN_HERE') {
    errors.push('请在配置文件中设置有效的 Telegram 机器人令牌');
}

if (!config.chrryServer || !config.chrryServer.apiKey) {
    errors.push('配置文件中缺少 chrryServer.apiKey');
} else if (config.chrryServer.apiKey === 'YOUR_CHRRY_SERVER_API_KEY_HERE') {
    errors.push('请在配置文件中设置有效的 Chrry 服务器 API 密钥');
}

if (!config.chrryServer || !config.chrryServer.baseUrl) {
    errors.push('配置文件中缺少 chrryServer.baseUrl');
}

if (errors.length > 0) {
    console.error('发现配置错误：');
    errors.forEach(error => console.error(`- ${error}`));
    console.log('\n请在 config.json 中更新正确的值并重新启动机器人。');
    process.exit(1);
}

console.log('配置有效。正在启动 Telegram 机器人...\n');

// Now start the main bot application
require('./telegram_bot.js');