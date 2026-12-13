// Preset labels available to every shop. Free posts may use only these labels.
export const FEED_POST_TAGS = [
  { value: "⭐ Today's Special", label: "⭐ Today's Special" },
  { value: "🆕 New Arrival", label: "🆕 New Arrival" },
  { value: "⚡ Flash Deal", label: "⚡ Flash Deal" },
  { value: "📦 New Stock", label: "📦 New Stock" },
  { value: "🎉 Festival Collection", label: "🎉 Festival Collection" },
];

export function buildFeedPostText({ premium = false, caption = "", tag = FEED_POST_TAGS[0].value } = {}) {
  const cleanCaption = premium ? String(caption || "").trim() : "";
  const cleanTag = FEED_POST_TAGS.some((item) => item.value === tag) ? tag : FEED_POST_TAGS[0].value;
  return [cleanTag, cleanCaption].filter(Boolean).join("\n");
}
