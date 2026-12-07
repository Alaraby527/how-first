import { Link } from 'react-router-dom';

const STEPS = ['拆解 JD', '场景取舍', '排除结论'];

export function StepNav({ id, current }: { id: string; current: 1 | 2 | 3 }) {
  const paths = [`/a/${id}`, `/a/${id}/challenge`, `/a/${id}/verdict`];
  return (
    <nav className="step-nav" aria-label="流程">
      {STEPS.map((label, index) => {
        const step = (index + 1) as 1 | 2 | 3;
        const cls = step === current ? 'step active' : step < current ? 'step done' : 'step';
        return (
          <Link key={label} className={cls} to={paths[index]!}>
            <span className="step-index">{step}</span>
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
