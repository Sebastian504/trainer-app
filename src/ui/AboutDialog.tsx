import { APP_VERSION } from '../appUpdate';
import { backdrop } from './backdrop';

const SOURCE_URL = 'https://github.com/Sebastian504/parborne';

/** The app's name and version, reached from the settings */
export function AboutDialog(props: { onClose: () => void }) {
  return (
    <div class="overlay" role="dialog" aria-label="About" {...backdrop(props.onClose)}>
      <div class="panel">
        <h2>Parborne</h2>
        <p>
          Version <strong>{APP_VERSION}</strong>
        </p>
        <p class="hint">
          MAJOR.MINOR.REVISION: the revision rises with every update and starts again at 0 with each
          new feature, which raises the minor number.
        </p>
        <p>
          <a href={`${import.meta.env.BASE_URL}user-guide.html`} target="_blank" rel="noopener">
            User guide
          </a>
          {' · '}
          <a href={`${import.meta.env.BASE_URL}privacy.html`} target="_blank" rel="noopener">
            Privacy notice
          </a>
        </p>
        <p class="hint">
          Copyright © 2026 Sebastian Bossung. Free software under the GNU General Public License,
          version 3 or later, without any warranty.
        </p>
        <p>
          <a href={SOURCE_URL} target="_blank" rel="noopener">
            Source code
          </a>
          {' · '}
          <a href={`${SOURCE_URL}/blob/main/LICENSE`} target="_blank" rel="noopener">
            License
          </a>
          {' · '}
          <a
            href={`${import.meta.env.BASE_URL}third-party-notices.txt`}
            target="_blank"
            rel="noopener"
          >
            Third-party notices
          </a>
        </p>
        <div class="row">
          <button class="primary" onClick={props.onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
