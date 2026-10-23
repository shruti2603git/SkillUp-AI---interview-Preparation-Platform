export default function PageHeader({ title, description }) {
  return (
    <div className="mb-6">
      <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{title}</h1>
      {description ? (
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">{description}</p>
      ) : null}
    </div>
  );
}
