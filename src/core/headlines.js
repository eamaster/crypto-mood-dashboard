export function analyzeSentimentWithKeywords(headlines) {
  const positiveKeywords = [
    "soar",
    "surge",
    "rally",
    "bull",
    "bullish",
    "gain",
    "gains",
    "rise",
    "rising",
    "up",
    "high",
    "moon",
    "pump",
    "breakthrough",
    "adoption",
    "institutional",
    "investment",
    "buy",
    "support",
    "strong",
    "growth",
    "increase",
    "positive",
    "optimistic",
    "confidence",
    "milestone",
    "achievement",
    "success",
    "upgrade",
    "partnership",
    "expansion",
    "innovation",
    "record",
    "all-time",
    "ath",
    "boost",
    "advance",
    "progress",
    "breakthrough",
    "approve",
    "approved",
  ];

  const negativeKeywords = [
    "crash",
    "dump",
    "bear",
    "bearish",
    "fall",
    "drop",
    "down",
    "low",
    "dip",
    "decline",
    "plunge",
    "collapse",
    "sell",
    "selling",
    "pressure",
    "fear",
    "panic",
    "concern",
    "worry",
    "risk",
    "volatile",
    "uncertainty",
    "loss",
    "losses",
    "negative",
    "pessimistic",
    "regulation",
    "ban",
    "hack",
    "attack",
    "fraud",
    "scam",
    "bubble",
    "warning",
    "alert",
    "crisis",
    "problem",
    "reject",
    "rejected",
    "struggle",
    "suffer",
    "plummet",
    "crash",
  ];

  const sentimentResults = [];

  headlines.forEach((headline) => {
    const text = (headline.title || headline).toLowerCase();
    const positiveMatches = positiveKeywords.filter((keyword) =>
      text.includes(keyword),
    );
    const negativeMatches = negativeKeywords.filter((keyword) =>
      text.includes(keyword),
    );

    let sentiment = "neutral";
    let confidence = 0.5; // Default neutral confidence

    if (positiveMatches.length > negativeMatches.length) {
      sentiment = "positive";
      confidence = Math.min(0.9, 0.6 + positiveMatches.length * 0.1);
    } else if (negativeMatches.length > positiveMatches.length) {
      sentiment = "negative";
      confidence = Math.min(0.9, 0.6 + negativeMatches.length * 0.1);
    } else if (positiveMatches.length > 0 || negativeMatches.length > 0) {
      confidence = 0.3; // Low confidence for mixed signals
    }

    sentimentResults.push({
      text: headline.title || headline,
      sentiment: sentiment,
      confidence: confidence,
      matches: {
        positive: positiveMatches,
        negative: negativeMatches,
      },
    });
  });

  // Calculate improved sentiment metrics
  const results = calculateImprovedSentimentMetrics(
    sentimentResults,
    headlines.length,
  );

  return {
    ...results,
    method: "keyword-analysis",
    analyzed: sentimentResults.length,
    total: headlines.length,
  };
}

function calculateImprovedSentimentMetrics(sentimentResults, totalHeadlines) {
  let positiveCount = 0;
  let negativeCount = 0;
  let neutralCount = 0;
  let totalConfidence = 0;
  let weightedScore = 0;

  sentimentResults.forEach((result) => {
    const sentiment = result.sentiment?.toLowerCase();
    const confidence = result.confidence || 0.5;

    totalConfidence += confidence;

    if (sentiment === "positive") {
      positiveCount++;
      weightedScore += confidence * 2; // Positive contributes +2 weighted by confidence
    } else if (sentiment === "negative") {
      negativeCount++;
      weightedScore -= confidence * 2; // Negative contributes -2 weighted by confidence
    } else {
      neutralCount++;
      // Neutral contributes 0 to weighted score
    }
  });

  const analyzed = sentimentResults.length;
  const avgConfidence = analyzed > 0 ? totalConfidence / analyzed : 0;

  // Calculate score on -5 to +5 scale, weighted by confidence
  const maxPossibleScore = analyzed * 2; // Maximum positive score
  const score =
    maxPossibleScore > 0 ? (weightedScore / maxPossibleScore) * 5 : 0;

  // Determine category with improved thresholds
  let category = "neutral";
  if (score >= 0.5) {
    category = "bullish";
  } else if (score <= -0.5) {
    category = "bearish";
  }

  // Improved confidence calculation
  // High confidence if: strong sentiment direction + high individual confidences
  const sentimentStrength = Math.abs(score) / 5; // 0-1 scale
  const overallConfidence = Math.min(
    0.95,
    avgConfidence * sentimentStrength + 0.3,
  );

  return {
    score: Math.round(score * 100) / 100,
    category,
    confidence: Math.round(overallConfidence * 100) / 100,
    breakdown: {
      positive: positiveCount,
      negative: negativeCount,
      neutral: neutralCount,
    },
    metrics: {
      average_individual_confidence: Math.round(avgConfidence * 100) / 100,
      sentiment_strength: Math.round(sentimentStrength * 100) / 100,
      weighted_score: Math.round(weightedScore * 100) / 100,
    },
  };
}

// =============================================================================
