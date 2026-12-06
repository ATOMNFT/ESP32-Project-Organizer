import { useEffect, useRef, useState } from 'react';
import { api, newId } from './local-api';
import { ImagePlus } from 'lucide-react';

type Photo = { id: string; url: string; name: string };

async function preparePhoto(file: File) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Choose a JPEG, PNG, or WebP image.');
  }
  if (file.size > 20 * 1024 * 1024) {
    throw new Error('Choose an image under 20 MB.');
  }

  const url = URL.createObjectURL(file);
  const bitmap = new Image();
  const canvas = document.createElement('canvas');
  try {
    bitmap.src = url;
    await bitmap.decode().catch(() => { throw new Error('This image could not be opened.'); });
    const scale = Math.min(1, 1600 / Math.max(bitmap.naturalWidth, bitmap.naturalHeight));
    canvas.width = Math.max(1, Math.round(bitmap.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(bitmap.naturalHeight * scale));
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('This browser could not prepare the image.');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

    for (const quality of [0.87, 0.7, 0.5]) {
      const data = canvas.toDataURL('image/jpeg', quality).split(',')[1];
      if (data && data.length <= 800_000) return data;
    }
    throw new Error('This photo is too detailed to upload. Try a smaller copy.');
  } finally {
    URL.revokeObjectURL(url);
    canvas.width = 0;
    canvas.height = 0;
  }
}

type Props = { projectId: string; saved: boolean; disabled: boolean };

export default function ReferencePhotos({ projectId, saved, disabled }: Props) {
  const endpoint = '/api/projects/' + projectId + '/photos';
  const [photos, setPhotos] = useState<Photo[] | null>(null);
  const [working, setWorking] = useState(false);
  const [problem, setProblem] = useState('');
  const [pending, setPending] = useState<string | null>(null);
  const retry = useRef<{ file: File; id: string } | null>(null);

  useEffect(() => {
    if (!saved) return;
    let cancelled = false;
    api.get<{ photos: Photo[] }>(endpoint).then(({ data }) => {
      if (!cancelled) setPhotos(data.photos);
    }).catch(() => {
      if (!cancelled) setProblem('Could not load reference photos.');
    });
    return () => { cancelled = true; };
  }, [endpoint, saved]);

  async function reload() {
    const { data } = await api.get<{ photos: Photo[] }>(endpoint);
    setPhotos(data.photos);
  }

  async function upload(file: File) {
    setProblem('');
    setWorking(true);
    try {
      const encoded = await preparePhoto(file);
      const id = retry.current?.file === file ? retry.current.id : newId();
      retry.current = { file, id };
      await api.post(endpoint, { id, name: file.name, encoded });
      retry.current = null;
      await reload();
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'Could not upload the photo.');
    } finally {
      setWorking(false);
    }
  }

  async function remove(id: string) {
    setWorking(true);
    setProblem('');
    try {
      await api.delete(endpoint + '/' + id);
      setPhotos(old => old?.filter(photo => photo.id !== id) ?? null);
      setPending(null);
    } catch {
      setProblem('Could not remove the reference photo. Try again.');
    } finally {
      setWorking(false);
    }
  }

  const blocked = disabled || working;
  return (
    <section className="reference-photos" aria-labelledby="reference-photos-heading">
      <h2 id="reference-photos-heading"><ImagePlus size={20} /> Reference photos</h2>
      {!saved ? <p>Save this project first to add wiring, pinout, or build photos.</p> : (
        <>
          <p>Upload JPEG, PNG, or WebP photos up to 20 MB. Up to 12 photos per project. Images are resized for storage.</p>
          <label className="photo-picker">
            <span>Add a reference photo</span>
            <input type="file" accept="image/jpeg,image/png,image/webp"
              disabled={blocked || photos === null || photos.length >= 12}
              onChange={event => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = '';
                if (file) void upload(file);
              }} />
          </label>
          {working && <p role="status">Working on reference photos…</p>}
          {problem && <p role="alert">{problem}</p>}
          {problem && <button type="button" className="quiet" disabled={blocked}
            onClick={() => {
              setProblem('');
              void reload().catch(() => setProblem('Could not load reference photos.'));
            }}>Refresh photos</button>}
          {problem && retry.current && <button type="button" className="quiet" disabled={blocked}
            onClick={() => { if (retry.current) void upload(retry.current.file); }}>Retry upload</button>}
          {photos?.length === 0 && <p>No reference photos yet.</p>}
          {!!photos?.length && (
            <ul className="photo-grid">
              {photos.map(photo => (
                <li key={photo.id}>
                  <a href={photo.url} target="_blank" rel="noopener noreferrer">
                    <img src={photo.url} alt={photo.name} loading="lazy" referrerPolicy="no-referrer" />
                  </a>
                  <p title={photo.name}>{photo.name}</p>
                  {pending === photo.id ? (
                    <div className="photo-actions">
                      <button type="button" className="danger" disabled={blocked}
                        onClick={() => void remove(photo.id)}>Confirm remove</button>
                      <button type="button" className="quiet" disabled={blocked}
                        onClick={() => setPending(null)}>Keep photo</button>
                    </div>
                  ) : (
                    <button type="button" className="quiet" disabled={blocked}
                      aria-label={'Remove ' + photo.name}
                      onClick={() => setPending(photo.id)}>Remove photo</button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
