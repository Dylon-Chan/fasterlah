import './footer.css';

export function installFooter() {
  const footer = document.getElementById('footer');
  const credit = document.createElement('span');
  credit.textContent = 'Built with Supabase at Builder Day Singapore';
  const repo = document.createElement('a');
  repo.href = 'https://github.com/Dylon-Chan/fasterlah';
  repo.target = '_blank';
  repo.rel = 'noopener noreferrer';
  repo.textContent = 'GitHub';
  repo.setAttribute('aria-label', 'FasterLah! on GitHub');
  footer.replaceChildren(credit, repo);
}
