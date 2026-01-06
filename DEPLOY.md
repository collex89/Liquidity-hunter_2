# 🎯 Liquidity Hunter - Cloud Deployment Guide

Deploy your trading bot to run **24/7 for FREE** on Railway.

## 🚀 Quick Deploy to Railway (Recommended)

### Step 1: Create GitHub Repository

1. Go to [github.com](https://github.com) and sign in (or create account)
2. Click **"New Repository"** (green button)
3. Name it: `liquidity-hunter` (or anything you like)
4. Keep it **Private** if you want
5. Click **"Create repository"**

### Step 2: Upload Your Code

**Option A: Using GitHub Web (Easiest)**

1. In your new repo, click **"uploading an existing file"**
2. Drag and drop ALL these files:
   - `server.js`
   - `package.json`
   - `railway.json`
   - `Procfile`
   - `.gitignore`
   - `public/` folder (with `index.html` inside)
3. Click **"Commit changes"**

**Option B: Using Git Command Line**

```bash
# In your trading-dashboard folder
git init
git add .
git commit -m "Initial commit"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/liquidity-hunter.git
git push -u origin main
```

### Step 3: Deploy on Railway

1. Go to [railway.app](https://railway.app)
2. Click **"Start a New Project"**
3. Select **"Deploy from GitHub repo"**
4. Connect your GitHub account (if not already)
5. Select your `liquidity-hunter` repository
6. Railway will auto-detect and deploy! ✨

### Step 4: Get Your Public URL

1. Once deployed, click on your project
2. Go to **Settings** → **Networking**
3. Click **"Generate Domain"**
4. You'll get a URL like: `liquidity-hunter-production.up.railway.app`

### Step 5: Access From Anywhere!

Open your Railway URL on:
- 💻 Your PC browser
- 📱 Your phone browser
- 🌍 Anywhere in the world!

---

## 📱 Mobile Access

Just bookmark your Railway URL on your phone:
```
https://your-app-name.up.railway.app
```

You'll get sound alerts when signals are found!

---

## ⚙️ Railway Free Tier Info

- **500 hours/month** free (plenty for a small bot)
- **Sleeps after 30 min inactivity** on free tier
- To keep alive: The dashboard auto-pings itself

### Upgrade Options (Optional)
- $5/month for always-on hosting
- Or use the free tier and it wakes up when you visit

---

## 🔧 Updating Your Bot

After making changes:

1. Update files on GitHub (upload or git push)
2. Railway auto-deploys within ~2 minutes
3. That's it!

---

## 🛠️ Troubleshooting

**Bot not starting?**
- Check Railway logs (Dashboard → Your Project → Logs)
- Make sure all files are uploaded correctly

**Can't access URL?**
- Make sure you generated a domain in Railway settings
- Wait 1-2 minutes after deploy

**APIs timing out?**
- This is normal for some regions
- MEXC usually works, bot will auto-retry

---

## 📁 Project Structure

```
liquidity-hunter/
├── server.js          # Main bot server
├── package.json       # Dependencies
├── railway.json       # Railway config
├── Procfile          # Start command
├── .gitignore        # Ignore node_modules
└── public/
    └── index.html    # Dashboard UI
```

---

## 🎉 Done!

Your bot now runs 24/7 in the cloud. Access it from any device, anywhere!

Questions? The bot scans every 30 minutes and shows alerts with:
- Entry price
- Stop Loss (with ATR buffer)
- Take Profit (3.5 R:R)
- Confidence score
- Sound alerts 🔔
