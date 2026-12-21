import { APP_VERSION } from '../appUpdate';
import { backdrop } from './backdrop';

/** The app's name and version, reached from the settings */
export function AboutDialog(props: { onClose: () => void }) {
  return (
    <div class="overlay" role="dialog" aria-label="About" {...backdrop(props.onClose)}>
      <div class="panel">
        <h2>Trainer App</h2>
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
