const installUrl = 'https://github.com/apps/codereviewerbyakash/installations/new';
const demoUrl = 'https://github.com/Akash-035/Akash-035/pull/1';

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
  <meta name="description" content="Automatic GitHub pull request reviews for bugs, edge cases, and missing tests.">
  <title>${escapeHtml(title)} · CodeReviewerByAkash</title>
  <link rel="stylesheet" href="/product.css">
</head>
<body>
  <header class="top"><div class="shell top-inner">
    <a class="brand" href="/" aria-label="CodeReviewerByAkash home"><span class="mark" aria-hidden="true"><i></i></span><span>CodeReviewer</span></a>
    <nav aria-label="Main navigation">${navigation || '<a href="/dashboard">Dashboard</a>'}</nav>
  </div></header>
  ${content}
  <footer class="shell footer"><span>CodeReviewer by Akash</span><a href="${installUrl}">GitHub App</a></footer>
</body>
</html>`;
}

export function landing() {
  return page('GitHub pull request reviews', `<main class="shell landing">
  <section class="hero" aria-labelledby="headline">
    <div class="hero-copy">
      <p class="eyebrow">Built for GitHub</p>
      <h1 id="headline">Review the diff.<br><em>Then merge.</em></h1>
      <p class="intro">Get a code review on every ready pull request in an approved repository. Catch edge cases and missing tests while the change is still fresh.</p>
      <div class="actions"><a class="button primary" href="${installUrl}">Install on GitHub</a><a class="text-link" href="${demoUrl}">View example PR</a></div>
    </div>
    <figure class="demo" aria-labelledby="demo-caption">
      <div class="demo-frame">
        <div class="demo-top"><span class="branch-icon" aria-hidden="true"></span><strong>Pull request #1</strong><code>score.js</code></div>
        <fieldset class="diff">
          <legend class="visually-hidden">Compare the sample pull request revisions</legend>
          <input type="radio" name="revision" id="original" checked><input type="radio" name="revision" id="updated">
          <div class="revisions"><label for="original">Original diff</label><label for="updated">After the fix</label></div>
          <div class="revision original">
            <div class="code-lines" aria-label="Original code change">
              <div><span>1</span><code>function averageScore(scores) {</code></div>
              <div><span>2</span><code>  const total = sum(scores);</code></div>
              <div class="highlight"><span>3</span><code>  return total / scores.length;</code></div>
              <div><span>4</span><code>}</code></div>
            </div>
            <div class="note"><span class="mark note-mark" aria-hidden="true"><i></i></span><div><strong>Handle empty scores</strong><p>An empty array returns <code>NaN</code>. Decide what an empty result should be and cover it with a test.</p></div></div>
          </div>
          <div class="revision updated">
            <div class="code-lines" aria-label="Updated code change">
              <div><span>1</span><code>function averageScore(scores) {</code></div>
              <div class="addition"><span>2</span><code>  if (scores.length === 0) return null;</code></div>
              <div><span>3</span><code>  const total = sum(scores);</code></div>
              <div><span>4</span><code>  return total / scores.length;</code></div>
              <div><span>5</span><code>}</code></div>
            </div>
            <div class="note"><span class="mark note-mark" aria-hidden="true"><i></i></span><div><strong>The next commit handles empty input</strong><p>The PR received a fresh review automatically after the update.</p></div></div>
          </div>
        </fieldset>
      </div>
      <figcaption id="demo-caption">Adapted from <a href="${demoUrl}">a real CodeReviewer pull request</a>.</figcaption>
    </figure>
  </section>
  <section class="workflow" id="workflow" aria-labelledby="workflow-title">
    <div class="workflow-intro"><h2 id="workflow-title">From install<br>to first review.</h2><a class="text-link" href="/dashboard">Open usage dashboard</a></div>
    <dl class="steps">
      <div><dt>Install the GitHub App</dt><dd>Choose the repositories you want to connect.</dd></div>
      <div><dt>Get repository approval</dt><dd>Find your repository ID and its approval status in the dashboard.</dd></div>
      <div><dt>Open a pull request</dt><dd>Use a branch in the approved repo. Reviews appear in the PR conversation.</dd></div>
    </dl>
  </section>
</main>`, '<a class="nav-how" href="#workflow">How it works</a><a class="nav-dashboard" href="/dashboard">Dashboard</a>');
}

export function panel(title, description, action = '') {
  return page(title, `<main class="shell dashboard"><section class="panel"><h1>${escapeHtml(title)}</h1><p>${escapeHtml(description)}</p>${action}</section></main>`);
}

export function dashboard(user, repositories, selected, approved, reviews, checkedAt = new Date()) {
  const options = repositories.map(repo =>
    `<option value="${repo.id}"${repo.id === selected?.id ? ' selected' : ''}>${escapeHtml(repo.full_name)}</option>`).join('');
  const rows = reviews.map(({ url, title, number, date }) => {
    const day = new Date(date).toISOString().slice(0, 10);
    return `<li><a href="${escapeHtml(url)}"><strong>${escapeHtml(title)}</strong><span>PR #${number}</span></a><time datetime="${day}">${day}</time></li>`;
  }).join('');
  const checkedTime = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(checkedAt);
  const picker = repositories.length === 1
    ? `<span class="repo-name">${escapeHtml(selected?.full_name)}</span><input type="hidden" name="repo" value="${selected?.id}"><button class="button secondary" type="submit">Refresh usage</button>`
    : `<select name="repo" id="repo">${options}</select><button class="button secondary" type="submit">Show usage</button>`;
  const repoLabel = repositories.length === 1 ? '<span>Repository</span>' : '<label for="repo">Repository</label>';
  const details = selected ? `<form class="picker" action="/dashboard">${repoLabel}<div>${picker}</div><p class="checked-at">Last checked <time datetime="${checkedAt.toISOString()}">${checkedTime} UTC</time></p></form>
  <div class="stats"><div class="panel"><span>Reviews posted</span><strong>${reviews.length}</strong><p>Across the 12 most recently updated pull requests.</p></div>
  <div class="panel"><span>Automatic reviews</span><strong>${approved ? 'Enabled' : 'Pending approval'}</strong><p>${approved ? 'Ready pull requests from branches in this repository can be reviewed.' : 'Share this repository ID with the app administrator to request approval.'}</p><code>${selected.id}</code></div></div>
  <section class="panel history"><h2>Recent reviews</h2>${rows ? `<ul>${rows}</ul>` : '<p>No bot reviews found in this repository’s recent pull requests.</p>'}</section>` :
    `<section class="panel"><h2>No connected repositories</h2><p>Install the app on a repository you can access, then reload this page.</p><a class="button primary" href="${installUrl}">Install on GitHub</a></section>`;
  return page('Usage dashboard', `<main class="shell dashboard"><p class="eyebrow">Signed in as @${escapeHtml(user.login)}</p><h1>Review usage</h1>${details}</main>`,
    '<form action="/auth/logout" method="post"><button class="button secondary">Sign out</button></form>');
}
