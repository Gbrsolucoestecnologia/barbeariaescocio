import { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Eye, EyeOff, Link2, Loader2, Pencil, Play, Trash2, Upload } from 'lucide-react';
import { api } from '../../lib/api';
import { useToast } from '../../lib/toast';
import { GALLERY_CATEGORIES } from '../../public/components/Gallery';
import { Badge, Btn, Empty, Field, ImageField, Input, Modal, PageHeader, Select, Spinner, Toggle, uploadFiles, useAction, useApi, useConfirm } from '../ui';

export default function GalleryAdmin() {
  const { data, reload, setData } = useApi<any[]>('/api/admin/gallery');
  const [category, setCategory] = useState('ambiente');
  const [uploading, setUploading] = useState(false);
  const [embed, setEmbed] = useState<{ url: string; caption: string } | null>(null);
  const [edit, setEdit] = useState<any>(null);
  const input = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const { run, busy } = useAction();
  const confirm = useConfirm();

  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    setUploading(true);
    try {
      const up = await uploadFiles(Array.from(files));
      await api.post('/api/admin/gallery', up.map((u) => ({ type: u.kind === 'video' ? 'video' : 'image', url: u.url, caption: '', category: u.kind === 'video' ? 'videos' : category, active: true })));
      toast('ok', `${up.length} arquivo(s) adicionados à galeria.`);
      reload();
    } catch (e: any) {
      toast('error', e.message);
    } finally {
      setUploading(false);
      if (input.current) input.current.value = '';
    }
  };

  const move = async (i: number, d: number) => {
    if (!data) return;
    const next = [...data];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    setData(next);
    await run(() => api.post('/api/admin/gallery/reorder', { ids: next.map((x) => x.id) }));
  };

  const save = async (it: any) => run(() => api.put(`/api/admin/gallery/${it.id}`, { type: it.type, url: it.url, thumb_url: it.thumb_url, caption: it.caption, category: it.category, active: !!it.active }), 'Mídia atualizada.');

  return (
    <>
      <PageHeader title="Galeria" subtitle="Fotos e vídeos exibidos na landing page, na ordem abaixo." actions={<>
        <Select className="!w-auto" aria-label="Categoria dos novos envios" value={category} onChange={(e) => setCategory(e.target.value)}>
          {Object.entries(GALLERY_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
        <Btn icon={<Link2 className="size-4" />} onClick={() => setEmbed({ url: '', caption: '' })}>Vídeo por link</Btn>
        <Btn variant="primary" icon={uploading ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />} disabled={uploading} onClick={() => input.current?.click()}>Enviar fotos/vídeos</Btn>
      </>} />
      <input ref={input} type="file" multiple accept="image/*,video/mp4,video/webm" hidden onChange={(e) => upload(e.target.files)} />

      {!data ? <Spinner /> : data.length === 0 ? <Empty title="Galeria vazia" text="Envie fotos do ambiente, cortes, barbas, equipe e bastidores. Imagens são comprimidas automaticamente." /> : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {data.map((g, i) => (
            <li key={g.id} className={`overflow-hidden rounded-lg border bg-coal ${g.active ? 'border-white/[0.07]' : 'border-white/[0.04] opacity-50'}`}>
              <div className="relative aspect-square bg-graphite">
                {g.type === 'image' ? <img src={g.url} alt="" className="h-full w-full object-cover" /> : g.type === 'video' ? <video src={g.url} muted className="h-full w-full object-cover" /> : <iframe src={g.url} title="vídeo" className="pointer-events-none h-full w-full" loading="lazy" />}
                {g.type !== 'image' && <span className="absolute left-2 top-2"><Badge tone="info"><Play className="mr-1 size-3" />{g.type === 'embed' ? 'Link' : 'Vídeo'}</Badge></span>}
                <span className="absolute right-2 top-2 rounded bg-black/70 px-1.5 text-xs">{i + 1}</span>
              </div>
              <div className="p-2">
                <p className="truncate text-xs text-bone">{g.caption || <span className="text-smoke">Sem legenda</span>}</p>
                <p className="text-[0.68rem] text-smoke">{GALLERY_CATEGORIES[g.category]}</p>
                <div className="mt-2 flex justify-between">
                  <div className="flex">
                    <Btn size="sm" variant="subtle" aria-label="Mover para trás" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp className="size-3.5 -rotate-90" /></Btn>
                    <Btn size="sm" variant="subtle" aria-label="Mover para frente" disabled={i === data.length - 1} onClick={() => move(i, 1)}><ArrowDown className="size-3.5 -rotate-90" /></Btn>
                  </div>
                  <div className="flex">
                    <Btn size="sm" variant="subtle" aria-label={g.active ? 'Ocultar' : 'Exibir'} onClick={async () => { await save({ ...g, active: !g.active }); reload(); }}>{g.active ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}</Btn>
                    <Btn size="sm" variant="subtle" aria-label="Editar" onClick={() => setEdit({ ...g })}><Pencil className="size-3.5" /></Btn>
                    <Btn size="sm" variant="subtle" aria-label="Excluir" onClick={async () => {
                      if (await confirm({ title: 'Excluir esta mídia da galeria?', danger: true, confirm: 'Excluir' }) === false) return;
                      if (await run(() => api.del(`/api/admin/gallery/${g.id}`), 'Removida.')) reload();
                    }}><Trash2 className="size-3.5 text-danger" /></Btn>
                  </div>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {embed && (
        <Modal open onClose={() => setEmbed(null)} title="Adicionar vídeo por link" footer={<><Btn onClick={() => setEmbed(null)}>Cancelar</Btn><Btn variant="primary" loading={busy} disabled={!embed.url} onClick={async () => {
          if (await run(() => api.post('/api/admin/gallery', { type: 'embed', url: embed.url, caption: embed.caption, category: 'videos', active: true }), 'Vídeo adicionado.')) { setEmbed(null); reload(); }
        }}>Adicionar</Btn></>}>
          <Field label="Link do YouTube, Vimeo ou Instagram"><Input value={embed.url} onChange={(e) => setEmbed({ ...embed, url: e.target.value })} placeholder="https://www.youtube.com/watch?v=..." /></Field>
          <Field label="Legenda" className="mt-3"><Input value={embed.caption} onChange={(e) => setEmbed({ ...embed, caption: e.target.value })} /></Field>
        </Modal>
      )}

      {edit && (
        <Modal open onClose={() => setEdit(null)} title="Editar mídia" footer={<><Btn onClick={() => setEdit(null)}>Cancelar</Btn><Btn variant="primary" loading={busy} onClick={async () => { if (await save(edit)) { setEdit(null); reload(); } }}>Salvar</Btn></>}>
          <div className="space-y-3">
            <Field label="Legenda"><Input value={edit.caption} onChange={(e) => setEdit({ ...edit, caption: e.target.value })} /></Field>
            <Field label="Categoria"><Select value={edit.category} onChange={(e) => setEdit({ ...edit, category: e.target.value })}>{Object.entries(GALLERY_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            {edit.type !== 'image' && <ImageField label="Capa do vídeo (opcional)" value={edit.thumb_url ?? ''} onChange={(u) => setEdit({ ...edit, thumb_url: u || null })} />}
            <Toggle checked={!!edit.active} onChange={(v) => setEdit({ ...edit, active: v })} label="Exibir no site" />
          </div>
        </Modal>
      )}
    </>
  );
}
