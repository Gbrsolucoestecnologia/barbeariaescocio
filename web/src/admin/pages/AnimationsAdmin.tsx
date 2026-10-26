import { SectionsPage, type SectionSpec } from '../SectionEditor';
import { PageHeader } from '../ui';

const SPEC: SectionSpec = {
  key: 'animations',
  title: 'Animações e experiência visual',
  description: 'Visitantes com "reduzir movimento" ativado no dispositivo sempre recebem a versão sem animações. Em aparelhos com pouco desempenho o parallax é desligado automaticamente.',
  fields: [
    { key: 'introEnabled', label: 'Exibir abertura com a logomarca', type: 'toggle' },
    { key: 'introFrequency', label: 'Frequência da abertura', type: 'select', options: [['session', 'Uma vez por sessão'], ['always', 'Em todas as visitas']] },
    { key: 'introLogoUrl', label: 'Logomarca da abertura (opcional)', type: 'image', hint: 'Se vazio, usa o logotipo cadastrado em Identidade.' },
    { key: 'introPhrase', label: 'Frase da abertura', type: 'text' },
    { key: 'introDurationMs', label: 'Duração da abertura', type: 'range', min: 1500, max: 4000, step: 100, unit: 's', hint: 'Entre 1,5 e 4 segundos. O visitante sempre pode pular.' },
    { key: 'intensity', label: 'Intensidade dos movimentos', type: 'select', options: [['suave', 'Suave'], ['moderada', 'Moderada'], ['cinematografica', 'Cinematográfica']] },
    { key: 'sectionAnimations', label: 'Animações de entrada das seções', type: 'toggle' },
    { key: 'parallax', label: 'Efeito parallax', type: 'toggle' },
    { key: 'hoverEffects', label: 'Efeitos ao passar o mouse', type: 'toggle' },
    { key: 'glowColor', label: 'Cor dos efeitos luminosos', type: 'color', hint: 'Reflexo de navalha, brilhos e contornos.' },
  ],
};

export default function AnimationsAdmin() {
  return (
    <>
      <PageHeader title="Animações e Experiência Visual" subtitle='Salve o rascunho e use "Pré-visualizar" para ver a abertura com as novas configurações.' />
      <SectionsPage specs={[SPEC]} previewQuery="&intro=1" />
    </>
  );
}
