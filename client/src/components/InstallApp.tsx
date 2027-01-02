import { useEffect, useState } from 'react';
import { canInstall, isStandalone, onInstallAvailabilityChange, promptInstall } from '../lib/pwa';
import Icon from './icons';
import { useToast } from './ui';

/** Settings card: install FinTrack as an app when the browser allows. */
export default function InstallApp() {
  const toast = useToast();
  const [available, setAvailable] = useState(canInstall());
  const [installed, setInstalled] = useState(isStandalone());

  useEffect(() => onInstallAvailabilityChange(() => {
    setAvailable(canInstall());
    setInstalled(isStandalone());
  }), []);

  async function install() {
    const accepted = await promptInstall();
    if (accepted) {
      setInstalled(true);
      toast('FinTrack installed. Find it on your home screen.');
    }
  }

  return (
    <section className="card">
      <div className="card-head">
        <div><h3>Install app</h3><p>FinTrack on your home screen</p></div>
        <span className="stat-icon icon-orange" style={{ width: 44, height: 44, borderRadius: 14, display: 'grid', placeItems: 'center' }}>
          <Icon name="phone" size={20} />
        </span>
      </div>
      {installed ? (
        <p className="muted-text" style={{ marginBottom: 0 }}>
          You are using the installed FinTrack app. It opens full-screen and keeps working
          with a weak connection; your money data always loads live and is never stored on the device.
        </p>
      ) : available ? (
        <>
          <p className="muted-text">
            Install FinTrack like a mobile app — its own icon, full-screen, and a fast
            offline shell. Your data always loads live.
          </p>
          <button className="btn primary" onClick={() => void install()}>
            <Icon name="download" size={16} />Install FinTrack app
          </button>
        </>
      ) : (
        <p className="muted-text" style={{ marginBottom: 0 }}>
          To install, open FinTrack in Chrome on Android and choose
          “Install app” from the browser menu. On iPhone, tap Share, then
          “Add to Home Screen”. The icon will appear on your home screen.
        </p>
      )}
    </section>
  );
}
