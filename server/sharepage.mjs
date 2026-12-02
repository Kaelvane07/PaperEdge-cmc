export const SHARE_PATH = /^\/s\/([A-Za-z0-9-]{8,64})\/?$/;

const escape = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function shareHtml(indexHtml, { id, preview, origin }) {
  const title = preview ? preview.title : "Link not found · PaperEdge";
  const description = preview ? preview.description.slice(0, 200) : "This share link was removed or never existed.";
  const url = `${origin}/s/${id}`;
  const tags = [
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="PaperEdge" />`,
    `<meta property="og:title" content="${escape(title)}" />`,
    `<meta property="og:description" content="${escape(description)}" />`,
    `<meta property="og:url" content="${escape(url)}" />`,
    `<meta name="twitter:title" content="${escape(title)}" />`,
    `<meta name="twitter:description" content="${escape(description)}" />`,
    preview
      ? [
          `<meta property="og:image" content="${escape(`${origin}/api/shares/${id}/card`)}" />`,
          `<meta property="og:image:width" content="1200" />`,
          `<meta property="og:image:height" content="630" />`,
          `<meta name="twitter:card" content="summary_large_image" />`,
          `<meta name="twitter:image" content="${escape(`${origin}/api/shares/${id}/card`)}" />`,
        ].join("\n    ")
      : `<meta name="twitter:card" content="summary" />`,
    `<meta name="robots" content="noindex" />`,
  ].join("\n    ");
  return indexHtml
    .replace(/<title>[^<]*<\/title>/, `<title>${escape(title)}</title>`)
    .replace(/<meta name="description"[^>]*>/, `<meta name="description" content="${escape(description)}" />`)
    .replace("</head>", `    ${tags}\n  </head>`);
}
