import { render } from 'preact';
import { browserChannel, handOver } from './coachLink';
import { HandedOver } from './ui/CoachLinkNotice';
import './ui/styles.css';

/** The link in the address, taken off the address bar so a reload or the back button does not apply it again */
function takeHash(): string {
  const hash = location.hash.slice(1);
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  return hash;
}

// A trainer accepts one Bluetooth connection, so a tab opened with a coach link hands it to the
// tab that is already open, and then does nothing, not even load the app (FR-16.8)
const channel = browserChannel();
const launchHash = takeHash();
if (launchHash && channel && (await handOver(channel, launchHash))) {
  render(<HandedOver />, document.getElementById('app')!);
} else {
  const { boot } = await import('./boot');
  boot(channel, launchHash, takeHash);
}
