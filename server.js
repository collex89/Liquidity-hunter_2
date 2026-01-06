// ═══════════════════════════════════════════════════════════════════════════════
// LIQUIDITY HUNTER - Web Dashboard with Real-Time Alerts
// Automated Market Structure & Liquidity Analysis on 30M Timeframe
// ═══════════════════════════════════════════════════════════════════════════════

const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const axios = require('axios');
const cron = require('node-cron');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

// ═══════════════════════════════════════════════════════════════════════════════
// CONFIGURATION
// ═══════════════════════════════════════════════════════════════════════════════

const config = {
  port: process.env.PORT || 3000,
  
  // Trading Pairs to Monitor
  tradingPairs: [
    'BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT',
    'XRPUSDT', 'ADAUSDT', 'AVAXUSDT', 'DOGEUSDT'
  ],
  
  // Analysis Settings
  timeframe: '30', // 30 minutes
  riskRewardRatio: 3.5,
  minConfidence: 65,
  
  // Scan Interval (every 30 minutes to match timeframe)
  scanInterval: '*/30 * * * *'
};

// Store signals and status
let signals = [];
let lastScan = null;
let isScanning = false;
let scanStats = { total: 0, signalsFound: 0 };

// ═══════════════════════════════════════════════════════════════════════════════
// SERVE STATIC DASHBOARD
// ═══════════════════════════════════════════════════════════════════════════════

app.use(express.static(path.join(__dirname, 'public')));

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// API endpoints
app.get('/api/signals', (req, res) => {
  res.json({ signals, lastScan, isScanning, stats: scanStats, config });
});

app.get('/api/scan', async (req, res) => {
  if (isScanning) {
    return res.json({ message: 'Scan already in progress' });
  }
  runFullScan();
  res.json({ message: 'Scan started' });
});

// ═══════════════════════════════════════════════════════════════════════════════
// MULTI-API FETCH (MEXC primary - works in Nigeria)
// ═══════════════════════════════════════════════════════════════════════════════

async function fetchCandles(symbol, interval = '30', limit = 100) {
  const baseSymbol = symbol.replace('USDT', '').toLowerCase();
  
  const apis = [
    // MEXC - Works well in Nigeria
    {
      name: 'MEXC',
      url: 'https://api.mexc.com/api/v3/klines',
      params: {
        symbol: symbol,
        interval: '30m',
        limit: limit
      },
      parseResponse: (data) => {
        if (!data || !Array.isArray(data)) return null;
        return data.map(candle => ({
          time: new Date(candle[0]).toISOString(),
          open: parseFloat(candle[1]),
          high: parseFloat(candle[2]),
          low: parseFloat(candle[3]),
          close: parseFloat(candle[4]),
          volume: parseFloat(candle[5])
        }));
      }
    },
    // Gate.io
    {
      name: 'Gate.io',
      url: `https://api.gateio.ws/api/v4/spot/candlesticks`,
      params: {
        currency_pair: `${baseSymbol.toUpperCase()}_USDT`,
        interval: '30m',
        limit: limit
      },
      parseResponse: (data) => {
        if (!data || !Array.isArray(data)) return null;
        return data.map(candle => ({
          time: new Date(parseInt(candle[0]) * 1000).toISOString(),
          open: parseFloat(candle[5]),
          high: parseFloat(candle[3]),
          low: parseFloat(candle[4]),
          close: parseFloat(candle[2]),
          volume: parseFloat(candle[1])
        })).reverse();
      }
    },
    // CoinGecko fallback
    {
      name: 'CoinGecko',
      url: `https://api.coingecko.com/api/v3/coins/${symbolToCoinId(symbol)}/ohlc`,
      params: {
        vs_currency: 'usd',
        days: '2'
      },
      parseResponse: (data) => {
        if (!data || !Array.isArray(data)) return null;
        return data.map(candle => ({
          time: new Date(candle[0]).toISOString(),
          open: candle[1],
          high: candle[2],
          low: candle[3],
          close: candle[4],
          volume: 0
        }));
      }
    }
  ];

  for (const api of apis) {
    try {
      const response = await axios.get(api.url, { 
        params: api.params,
        timeout: 15000 
      });
      
      const candles = api.parseResponse(response.data);
      if (candles && candles.length > 0) {
        io.emit('log', { type: 'success', message: `${symbol}: ${api.name} ✓` });
        return candles;
      }
    } catch (error) {
      io.emit('log', { type: 'warning', message: `${symbol}: ${api.name} failed` });
      continue;
    }
  }
  
  io.emit('log', { type: 'error', message: `${symbol}: All APIs failed` });
  return null;
}

function symbolToCoinId(symbol) {
  const map = {
    'BTCUSDT': 'bitcoin',
    'ETHUSDT': 'ethereum',
    'SOLUSDT': 'solana',
    'BNBUSDT': 'binancecoin',
    'XRPUSDT': 'ripple',
    'ADAUSDT': 'cardano',
    'AVAXUSDT': 'avalanche-2',
    'DOGEUSDT': 'dogecoin'
  };
  return map[symbol] || symbol.replace('USDT', '').toLowerCase();
}

// ═══════════════════════════════════════════════════════════════════════════════
// MARKET STRUCTURE ANALYSIS ENGINE
// ═══════════════════════════════════════════════════════════════════════════════

function analyzeMarketStructure(candles) {
  if (!candles || candles.length < 50) return null;

  const swingPoints = [];
  const lookback = 5;

  for (let i = lookback; i < candles.length - lookback; i++) {
    const current = candles[i];
    let isSwingHigh = true;
    let isSwingLow = true;

    for (let j = 1; j <= lookback; j++) {
      if (candles[i - j].high >= current.high || candles[i + j].high >= current.high) {
        isSwingHigh = false;
      }
      if (candles[i - j].low <= current.low || candles[i + j].low <= current.low) {
        isSwingLow = false;
      }
    }

    if (isSwingHigh) {
      swingPoints.push({ type: 'high', price: current.high, index: i, time: current.time });
    }
    if (isSwingLow) {
      swingPoints.push({ type: 'low', price: current.low, index: i, time: current.time });
    }
  }

  const recentSwings = swingPoints.slice(-8);
  const highs = recentSwings.filter(s => s.type === 'high');
  const lows = recentSwings.filter(s => s.type === 'low');

  let trend = 'RANGING';
  let structure = [];

  if (highs.length >= 2 && lows.length >= 2) {
    const lastHighs = highs.slice(-2);
    const lastLows = lows.slice(-2);

    const higherHighs = lastHighs[1]?.price > lastHighs[0]?.price;
    const higherLows = lastLows[1]?.price > lastLows[0]?.price;
    const lowerHighs = lastHighs[1]?.price < lastHighs[0]?.price;
    const lowerLows = lastLows[1]?.price < lastLows[0]?.price;

    if (higherHighs && higherLows) {
      trend = 'BULLISH';
      structure = ['HH', 'HL'];
    } else if (lowerHighs && lowerLows) {
      trend = 'BEARISH';
      structure = ['LH', 'LL'];
    } else if (higherLows && lowerHighs) {
      trend = 'CONSOLIDATING';
      structure = ['LH', 'HL'];
    }
  }

  let bos = null;
  if (swingPoints.length >= 4) {
    const lastSwing = swingPoints[swingPoints.length - 1];
    const prevSameType = swingPoints.filter(s => s.type === lastSwing.type).slice(-2)[0];
    
    if (prevSameType) {
      if (lastSwing.type === 'high' && lastSwing.price > prevSameType.price) {
        bos = { type: 'BULLISH_BOS', price: prevSameType.price };
      } else if (lastSwing.type === 'low' && lastSwing.price < prevSameType.price) {
        bos = { type: 'BEARISH_BOS', price: prevSameType.price };
      }
    }
  }

  let choch = null;
  if (trend === 'BULLISH' && swingPoints.length >= 3) {
    const lastLow = lows[lows.length - 1];
    const prevLow = lows[lows.length - 2];
    if (lastLow && prevLow && lastLow.price < prevLow.price) {
      choch = { type: 'BEARISH_CHOCH', price: prevLow.price };
    }
  } else if (trend === 'BEARISH' && swingPoints.length >= 3) {
    const lastHigh = highs[highs.length - 1];
    const prevHigh = highs[highs.length - 2];
    if (lastHigh && prevHigh && lastHigh.price > prevHigh.price) {
      choch = { type: 'BULLISH_CHOCH', price: prevHigh.price };
    }
  }

  return { trend, structure, swingPoints, bos, choch, highs, lows };
}

// ═══════════════════════════════════════════════════════════════════════════════
// LIQUIDITY ZONE DETECTION
// ═══════════════════════════════════════════════════════════════════════════════

function detectLiquidityZones(candles, swingPoints) {
  if (!candles || !swingPoints) return { buySide: [], sellSide: [] };

  const buySideLiquidity = [];
  const sellSideLiquidity = [];

  const highs = swingPoints.filter(s => s.type === 'high');
  const lows = swingPoints.filter(s => s.type === 'low');

  highs.forEach(swing => {
    const zone = {
      price: swing.price,
      upperBound: swing.price * 1.002,
      lowerBound: swing.price,
      strength: 0,
      swept: false,
      time: swing.time
    };

    const futureCandles = candles.filter((c, i) => i > swing.index);
    for (const candle of futureCandles) {
      if (candle.high > zone.upperBound) {
        zone.swept = true;
        break;
      }
    }

    const tests = candles.filter(c => 
      c.high >= zone.lowerBound * 0.999 && c.high <= zone.upperBound * 1.001
    ).length;
    zone.strength = Math.min(tests, 5);

    if (!zone.swept && zone.strength >= 2) {
      buySideLiquidity.push(zone);
    }
  });

  lows.forEach(swing => {
    const zone = {
      price: swing.price,
      upperBound: swing.price,
      lowerBound: swing.price * 0.998,
      strength: 0,
      swept: false,
      time: swing.time
    };

    const futureCandles = candles.filter((c, i) => i > swing.index);
    for (const candle of futureCandles) {
      if (candle.low < zone.lowerBound) {
        zone.swept = true;
        break;
      }
    }

    const tests = candles.filter(c => 
      c.low >= zone.lowerBound * 0.999 && c.low <= zone.upperBound * 1.001
    ).length;
    zone.strength = Math.min(tests, 5);

    if (!zone.swept && zone.strength >= 2) {
      sellSideLiquidity.push(zone);
    }
  });

  return { 
    buySide: buySideLiquidity.slice(-5), 
    sellSide: sellSideLiquidity.slice(-5)
  };
}

// ═══════════════════════════════════════════════════════════════════════════════
// TRADE SIGNAL GENERATOR
// ═══════════════════════════════════════════════════════════════════════════════

function generateTradeSignal(symbol, candles, marketStructure, liquidityZones) {
  if (!candles || !marketStructure || !liquidityZones) return null;

  const currentPrice = candles[candles.length - 1].close;

  // BULLISH SIGNAL
  if (marketStructure.trend === 'BULLISH' || marketStructure.choch?.type === 'BULLISH_CHOCH') {
    const sweptSellSide = liquidityZones.sellSide.filter(z => z.swept).length > 0;
    
    if (sweptSellSide || marketStructure.bos?.type === 'BULLISH_BOS') {
      const recentLow = marketStructure.lows.slice(-2).sort((a, b) => a.price - b.price)[0];
      const avgRange = candles.slice(-20).reduce((sum, c) => sum + (c.high - c.low), 0) / 20;
      const slBuffer = avgRange * 1.5;
      const stopLoss = recentLow ? recentLow.price - slBuffer : currentPrice * 0.97;
      const riskAmount = currentPrice - stopLoss;
      const takeProfit = currentPrice + (riskAmount * config.riskRewardRatio);

      const confidence = calculateConfidence(marketStructure, liquidityZones, 'LONG');
      
      if (confidence >= config.minConfidence) {
        return {
          id: Date.now(),
          type: 'LONG',
          symbol: symbol,
          entry: currentPrice,
          stopLoss: stopLoss,
          takeProfit: takeProfit,
          riskReward: config.riskRewardRatio,
          confidence: confidence,
          reason: buildReason(marketStructure, liquidityZones, 'LONG'),
          timestamp: new Date().toISOString(),
          structure: marketStructure.structure.join(' → '),
          trend: marketStructure.trend
        };
      }
    }
  }

  // BEARISH SIGNAL
  if (marketStructure.trend === 'BEARISH' || marketStructure.choch?.type === 'BEARISH_CHOCH') {
    const sweptBuySide = liquidityZones.buySide.filter(z => z.swept).length > 0;

    if (sweptBuySide || marketStructure.bos?.type === 'BEARISH_BOS') {
      const recentHigh = marketStructure.highs.slice(-2).sort((a, b) => b.price - a.price)[0];
      const avgRange = candles.slice(-20).reduce((sum, c) => sum + (c.high - c.low), 0) / 20;
      const slBuffer = avgRange * 1.5;
      const stopLoss = recentHigh ? recentHigh.price + slBuffer : currentPrice * 1.03;
      const riskAmount = stopLoss - currentPrice;
      const takeProfit = currentPrice - (riskAmount * config.riskRewardRatio);

      const confidence = calculateConfidence(marketStructure, liquidityZones, 'SHORT');
      
      if (confidence >= config.minConfidence) {
        return {
          id: Date.now() + 1,
          type: 'SHORT',
          symbol: symbol,
          entry: currentPrice,
          stopLoss: stopLoss,
          takeProfit: takeProfit,
          riskReward: config.riskRewardRatio,
          confidence: confidence,
          reason: buildReason(marketStructure, liquidityZones, 'SHORT'),
          timestamp: new Date().toISOString(),
          structure: marketStructure.structure.join(' → '),
          trend: marketStructure.trend
        };
      }
    }
  }

  return null;
}

function calculateConfidence(structure, liquidity, direction) {
  let score = 50;
  if (direction === 'LONG' && structure.trend === 'BULLISH') score += 15;
  if (direction === 'SHORT' && structure.trend === 'BEARISH') score += 15;
  if (structure.bos) score += 10;
  if (structure.choch) score += 15;
  const relevantLiquidity = direction === 'LONG' ? liquidity.sellSide : liquidity.buySide;
  if (relevantLiquidity.some(z => z.swept)) score += 10;
  return Math.min(score, 95);
}

function buildReason(structure, liquidity, direction) {
  const reasons = [];
  if (structure.trend === 'BULLISH' && direction === 'LONG') {
    reasons.push('Bullish structure (HH/HL)');
  } else if (structure.trend === 'BEARISH' && direction === 'SHORT') {
    reasons.push('Bearish structure (LH/LL)');
  }
  if (structure.bos) reasons.push(structure.bos.type.replace('_', ' '));
  if (structure.choch) reasons.push(structure.choch.type.replace('_', ' '));
  const relevantLiquidity = direction === 'LONG' ? liquidity.sellSide : liquidity.buySide;
  if (relevantLiquidity.some(z => z.swept)) {
    reasons.push(`${direction === 'LONG' ? 'Sell' : 'Buy'}-side liquidity swept`);
  }
  return reasons.join(' • ');
}

// ═══════════════════════════════════════════════════════════════════════════════
// MAIN SCAN FUNCTION
// ═══════════════════════════════════════════════════════════════════════════════

async function runFullScan() {
  if (isScanning) return;
  
  isScanning = true;
  io.emit('scanStart');
  io.emit('log', { type: 'info', message: `Starting scan at ${new Date().toLocaleTimeString()}` });
  
  const newSignals = [];
  
  for (const symbol of config.tradingPairs) {
    try {
      io.emit('log', { type: 'info', message: `Analyzing ${symbol}...` });
      
      const candles = await fetchCandles(symbol, config.timeframe);
      if (!candles) continue;
      
      const structure = analyzeMarketStructure(candles);
      if (!structure) continue;
      
      const liquidity = detectLiquidityZones(candles, structure.swingPoints);
      const signal = generateTradeSignal(symbol, candles, structure, liquidity);
      
      if (signal) {
        newSignals.push(signal);
        io.emit('log', { type: 'success', message: `✅ ${symbol}: ${signal.type} signal found!` });
      } else {
        io.emit('log', { type: 'info', message: `${symbol}: No setup` });
      }
      
      await new Promise(resolve => setTimeout(resolve, 300));
      
    } catch (error) {
      io.emit('log', { type: 'error', message: `${symbol}: Error - ${error.message}` });
    }
  }
  
  // Add new signals to the list
  if (newSignals.length > 0) {
    signals = [...newSignals, ...signals].slice(0, 50);
    io.emit('newSignals', newSignals);
  }
  
  lastScan = new Date().toISOString();
  isScanning = false;
  scanStats.total++;
  scanStats.signalsFound += newSignals.length;
  
  io.emit('scanComplete', { 
    signalsFound: newSignals.length, 
    lastScan,
    totalSignals: signals.length 
  });
  
  io.emit('log', { type: 'info', message: `Scan complete. Found ${newSignals.length} signals.` });
}

// ═══════════════════════════════════════════════════════════════════════════════
// SOCKET.IO CONNECTION
// ═══════════════════════════════════════════════════════════════════════════════

io.on('connection', (socket) => {
  console.log('Client connected');
  
  // Send current state
  socket.emit('init', { signals, lastScan, isScanning, config });
  
  socket.on('requestScan', () => {
    runFullScan();
  });
  
  socket.on('clearSignals', () => {
    signals = [];
    io.emit('signalsCleared');
  });
  
  socket.on('disconnect', () => {
    console.log('Client disconnected');
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// START SERVER & SCHEDULER
// ═══════════════════════════════════════════════════════════════════════════════

server.listen(config.port, () => {
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('  🎯 LIQUIDITY HUNTER - Web Dashboard');
  console.log('  📊 30-Minute Market Structure & Liquidity Scanner');
  console.log('═══════════════════════════════════════════════════════════════');
  console.log(`\n🌐 Dashboard running at: http://localhost:${config.port}`);
  console.log(`📊 Monitoring ${config.tradingPairs.length} pairs`);
  console.log(`⏰ Auto-scan scheduled: Every 30 minutes`);
  console.log(`🎯 Risk/Reward: ${config.riskRewardRatio}`);
  console.log(`\n💡 Open http://localhost:${config.port} in your browser!\n`);
});

// Schedule automatic scans
cron.schedule(config.scanInterval, () => {
  console.log('Running scheduled scan...');
  runFullScan();
});

// Run initial scan after 3 seconds
setTimeout(() => {
  runFullScan();
}, 3000);
