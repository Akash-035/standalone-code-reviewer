const installUrl = 'https://github.com/apps/codereviewerbyakash/installations/new';
const demoUrl = 'https://github.com/Akash-035/Akash-035/pull/1#pullrequestreview-6175714279';

export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

export function page(title, content, navigation = '') {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="CodeReviewerByAkash gives your GitHub pull requests a second look.">
  <title>${escapeHtml(title)} · CodeReviewerByAkash</title>
  <link rel="stylesheet" href="/product.css">
</head>
<body>
  <header class="top"><div class="shell top-inner">
    <a class="brand" href="/" aria-label="CodeReviewerByAkash home"><span class="mark" aria-hidden="true">&lt;✓&gt;</span><span>CodeReviewer<span class="by"> by Akash</span></span></a>
    <nav aria-label="Main navigation">${navigation || '<a href="/dashboard">Dashboard</a>'}</nav>
  </div></header>
  ${content}
  <footer class="shell footer"><span>CodeReviewer by Akash</span><a href="${installUrl}">GitHub App</a></footer>
</body>
</html>`;
}

export function landing() {
  return page('Pull request reviews', `<main class="shell landing">
  <section class="hero">
    <div>
      <p class="eyebrow"><span></span> GitHub pull request reviews</p>
      <h1>A second look<br>before you merge<span>.</span></h1>
      <p class="intro">Get an AI review right on your pull request. Catch likely regressions, overlooked edge cases, and missing tests while the changes are fresh.</p>
      <div class="actions"><a class="button primary" href="${installUrl}">Install on GitHub</a><a class="button secondary" href="${demoUrl}">See a real review</a></div>
    </div>
    <article class="example" aria-label="Example pull request review">
      <header><span class="mark small" aria-hidden="true">&lt;✓&gt;</span><div><strong>AI code review</strong><span>Example from the public test PR</span></div></header>
      <div class="code"><span>score.js</span><code>return total / scores.length;</code></div>
      <div class="finding"><strong>Handle empty scores</strong><p>An empty input makes the result <code>NaN</code>. Decide how the function should represent an empty score set and add a test for it.</p></div>
    </article>
  </section>
  <section class="workflow" aria-labelledby="workflow"><h2 id="workflow">From install to review</h2><div class="steps">
    <div><h3>Install on a repository</h3><p>Choose which repositories the GitHub App can see.</p></div>
    <div><h3>Get review access</h3><p>Automatic reviews begin after your repository is approved. Your dashboard shows its approval status.</p></div>
    <div><h3>Open a pull request</h3><p>Open or update a ready PR from a branch in the approved repository. Read the review in GitHub.</p></div>
  </div></section>
</main>`, '<a href="#workflow">How it works</a><a href="/dashboard">Dashboard</a>');
}

export function panel(title, description, action = '') {
  return page(title, `<main class="shell dashboard"><section class="panel"><h1>${escapeHtml(title)}</h1><p>${escapeHtml(description)}</p>${action}</section></main>`);
}

export function dashboard(user, repositories, selected, approved, reviews) {
  const options = repositories.map(repo =>
    `<option value="${repo.id}"${repo.id === selected?.id ? ' selected' : ''}>${escapeHtml(repo.full_name)}</option>`).join('');
  const rows = reviews.map(({ url, title, number, date }) => {
    const day = new Date(date).toISOString().slice(0, 10);
    return `<li><a href="${escapeHtml(url)}"><strong>${escapeHtml(title)}</strong><span>PR #${number}</span></a><time datetime="${day}">${day}</time></li>`;
  }).join('');
  const details = selected ? `<form class="picker" action="/dashboard"><label for="repo">Repository</label><div><select name="repo" id="repo">${options}</select><button class="button secondary">Show usage</button></div></form>
  <div class="stats"><div class="panel"><span>Reviews posted</span><strong>${reviews.length}</strong><p>Across the 12 most recently updated pull requests.</p></div>
  <div class="panel"><span>Automatic reviews</span><strong>${approved ? 'Enabled' : 'Pending approval'}</strong><p>${approved ? 'Ready pull requests from branches in this repository can be reviewed.' : 'Share this repository ID with the app administrator to request approval.'}</p><code>${selected.id}</code></div></div>
  <section class="panel history"><h2>Recent reviews</h2>${rows ? `<ul>${rows}</ul>` : '<p>No bot reviews found in this repository’s recent pull requests.</p>'}</section>` :
    `<section class="panel"><h2>No connected repositories</h2><p>Install the app on a repository you can access, then reload this page.</p><a class="button primary" href="${installUrl}">Install on GitHub</a></section>`;
  return page('Usage dashboard', `<main class="shell dashboard"><p class="eyebrow">Signed in as @${escapeHtml(user.login)}</p><h1>Review usage</h1>${details}</main>`,
    '<form action="/auth/logout" method="post"><button class="button secondary">Sign out</button></form>');
}
