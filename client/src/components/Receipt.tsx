import { useEffect, useState } from 'react';
import { receiptObjectUrl } from '../lib/api';
import Icon from './icons';
import { Modal, useToast } from './ui';

/**
 * Receipt thumbnail for a transaction row. Loads the photo through
 * the authenticated owner-only endpoint; clicking opens the full
 * receipt in a modal. Falls back to a receipt icon while loading
 * or if the image cannot be fetched.
 */
export default function ReceiptThumb({ transactionId, title }: {
  transactionId: string; title: string;
}) {
  const toast = useToast();
  const [url, setUrl] = useState('');
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let live = true;
    let objectUrl = '';
    receiptObjectUrl(transactionId)
      .then((u) => {
        objectUrl = u;
        if (live) setUrl(u);
        else URL.revokeObjectURL(u);
      })
      .catch(() => { /* icon fallback stays */ });
    return () => {
      live = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [transactionId]);

  async function show() {
    if (url) { setOpen(true); return; }
    try {
      const u = await receiptObjectUrl(transactionId);
      setUrl(u);
      setOpen(true);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not load the receipt photo.', 'error');
    }
  }

  return (
    <>
      <button type="button" className="receipt-thumb" onClick={() => void show()}
        aria-label={`View receipt photo for ${title}`} title="View receipt photo">
        {url
          ? <img src={url} alt="" loading="lazy" />
          : <Icon name="image" size={17} />}
      </button>
      {open && url && (
        <Modal title="Receipt photo" onClose={() => setOpen(false)} wide className="receipt-modal">
          <div className="receipt-full">
            <img src={url} alt={`Receipt photo for ${title}`} />
            <p className="muted-text">{title}</p>
          </div>
        </Modal>
      )}
    </>
  );
}
