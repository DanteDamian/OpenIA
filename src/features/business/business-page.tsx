import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAccess } from "@/lib/auth/session";
import { validUuid } from "@/lib/auth/validation";
import { resources, translations, canWrite, businessSort, type BusinessRow } from "@/lib/business/model";
import { portfolio } from "@/lib/business/portfolio";
import { relationChoices } from "@/lib/business/data";
import { listOptions, literalSearch, type ListParams } from "@/lib/clients/model";
import { Pagination } from "@/features/clients/pagination";
import { BusinessForm } from "./business-form";
import { cents, formatMoney } from "@/lib/business/validation";
import { bogotaToday, deadlineAlert } from "@/lib/business/deadline-alert";
export async function BusinessPage({resource,params={},id}: {resource:string;params?:ListParams;id?:string}) {
  const definition=Object.hasOwn(resources,resource) ? resources[resource] : null;
  if(!definition) notFound();
  const access=await requireAccess();
  if(id && !validUuid(id)) notFound();
  const options=listOptions(params);
  const isExpense = resource === "gastos";
  const expenseScope = isExpense && (params.imputacion === "operacion" || params.imputacion === "proyecto")
    ? params.imputacion : "";
  const today=resource==="convocatorias" ? bogotaToday() : "";
  const listFields=definition.listFields || [definition.label,definition.statusField || "status"];
  const sorting=businessSort(params,listFields);
  const allowedStatuses=definition.fields.find(field=>field.name===definition.statusField)?.options || [];
  const filterStatus=typeof params.status === "string" && allowedStatuses.includes(params.status) ? params.status : "";
  let query=access.supabase.from(definition.table).select(["id",...definition.fields.map(field=>field.type==="money" ? `${field.name}::text` : field.name),...(resource==="cotizaciones" ? ["total::text"] : [])].join(","),{count:"exact"}).eq("organization_id",access.organizationId);
  const projectFilter=resource==="actividades" && typeof params.project_id==="string" && validUuid(params.project_id) ? params.project_id : "";
  if(projectFilter) query=query.eq("project_id",projectFilter);
  if(id) query=query.eq("id",id);
  else {
    if(options.q) query=query.ilike(definition.label,`%${literalSearch(options.q)}%`);
    if(filterStatus) query=query.eq(definition.statusField!,filterStatus);
    if (expenseScope === "operacion") query = query.is("project_id", null);
    if (expenseScope === "proyecto") query = query.not("project_id", "is", null);
  }
  const {data,error,count}=await query
    .order(sorting.sort || "created_at",{ascending:sorting.sort ? sorting.direction === "asc" : false,nullsFirst:false})
    .order("id")
    .range(id ? 0 : (options.page-1)*25,id ? 0 : options.page*25-1);
  if(!error && id && !data?.length) notFound();
  let choices: Awaited<ReturnType<typeof relationChoices>>={}; let choiceError=false;
  try { choices=await relationChoices(access.supabase,access.organizationId,resource); } catch { choiceError=true; }
  const rows=(data || []) as unknown as BusinessRow[]; const row=rows[0];
  const projectSummary=id && resource==="proyectos" ? (await portfolio(access).catch(()=>null))?.projectSummary.find(project=>project.id===id) : undefined;
  const canEdit=canWrite(access.role,definition) && !error && !choiceError;
  const display=(key:string,value:string|null) => {
    const field=definition.fields.find(field=>field.name===key);
    if (!value && isExpense && key === "project_id") return "Operación de la empresa";
    if(!value) return "Sin registrar";
    if(field?.relation) return choices[field.relation]?.find(choice=>choice.id===value)?.label || "Relación no disponible";
    if(field?.type === "money" || key === "total") { try{return formatMoney(cents(value));}catch{return "Importe inválido";} }
    return translations[value] || value;
  };
  const listValue=(field:string,item:BusinessRow) => {
    const value=item[field];
    if(resource==="convocatorias" && field==="link")
      return value && /^https?:\/\//i.test(value)
        ? <a href={value} target="_blank" rel="noopener noreferrer" className="text-teal-800 underline">Abrir enlace <span aria-hidden="true">↗</span></a>
        : <span className="text-slate-500">Sin enlace</span>;
    if(resource==="convocatorias" && field==="observations")
      return !value ? <span className="text-slate-500">Sin registrar</span>
        : value.length > 140
          ? <details className="max-w-xs"><summary className="cursor-pointer whitespace-pre-wrap break-words">{value.slice(0,140)}… Ver más</summary><p className="mt-2 whitespace-pre-wrap break-words">{value}</p></details>
          : <span className="block max-w-xs whitespace-pre-wrap break-words">{value}</span>;
    if(resource==="convocatorias" && field==="presentation_date") {
      const alert=deadlineAlert(value,item.status,today);
      const tones={red:"bg-red-100 text-red-800",yellow:"bg-amber-100 text-amber-900",green:"bg-emerald-100 text-emerald-800",neutral:"bg-slate-100 text-slate-600"};
      return <div className="flex min-w-32 flex-col items-start gap-1"><span>{display(field,value)}</span><span className={`rounded-full px-2 py-1 text-xs font-semibold ${tones[alert.tone]}`}>{alert.label}</span></div>;
    }
    return display(field,value);
  };
  const listHref=(field:string) => {
    const nextDirection=sorting.sort === field && sorting.direction === "asc" ? "desc" : "asc";
    const search=new URLSearchParams({sort:field,direction:nextDirection});
    if(options.q) search.set("q",options.q);
    if(filterStatus) search.set("status",filterStatus);
    if(projectFilter) search.set("project_id",projectFilter);
    if (expenseScope) search.set("imputacion", expenseScope);
    return `/${resource}?${search}`;
  };
  return <>
    {id && <Link href={`/${resource}`} className="text-sm text-teal-800 underline">← Volver al listado</Link>}
    <p className="eyebrow mt-4">ESPACIO DE TRABAJO</p><h1 className="mt-2 text-3xl font-semibold">{id ? String(row?.[definition.label] || definition.title) : definition.title}</h1>
    <p className="mt-3 text-sm text-slate-500">Información real de tu organización · COP</p>
    {resource==="convocatorias" && !id && <div className="mt-3 flex flex-wrap gap-3">
      <Link href="/convocatorias/radar" className="inline-flex rounded-lg border border-teal-700 px-4 py-2 font-semibold text-teal-800">Abrir Radar GeoIA →</Link>
      <Link href="/convocatorias/reportes-scout" className="inline-flex rounded-lg border border-teal-700 px-4 py-2 font-semibold text-teal-800">Reportes de Scout →</Link>
    </div>}
    {error && <p role="alert" className="card mt-6 p-6 text-red-700">No fue posible consultar los registros.</p>}
    {choiceError && <p role="alert" className="card mt-6 p-6 text-red-700">No fue posible cargar las relaciones. Recarga antes de guardar.</p>}
    {canEdit && <BusinessForm resource={resource} choices={choices} row={id ? row : undefined} defaults={projectFilter ? {project_id:projectFilter} : isExpense && !id ? {status:"recorded"} : {}} />}
    {!id && <form key={`${options.q}:${filterStatus}`} method="get" className="mt-6 flex flex-wrap gap-3">
      {projectFilter && <input type="hidden" name="project_id" value={projectFilter} />}
      {sorting.sort && <><input type="hidden" name="sort" value={sorting.sort} /><input type="hidden" name="direction" value={sorting.direction} /></>}
      <label className="text-sm">Buscar<input name="q" type="search" maxLength={100} defaultValue={options.q} className="ml-2 rounded-lg border bg-white p-3" /></label>
      <label className="text-sm">Estado<select name="status" defaultValue={filterStatus} className="ml-2 rounded-lg border bg-white p-3"><option value="">Todos</option>{allowedStatuses.map(value=><option key={value} value={value}>{translations[value] || value}</option>)}</select></label>
      {isExpense && <label className="text-sm">Imputación
        <select name="imputacion" defaultValue={expenseScope} className="ml-2 rounded-lg border bg-white p-3">
          <option value="">Todas</option>
          <option value="operacion">Operación de la empresa</option>
          <option value="proyecto">Gastos de proyecto</option>
        </select>
      </label>}
      <button type="submit" className="button-primary">Buscar</button><Link href={`/${resource}`} className="p-3 text-sm underline">Limpiar</Link>
    </form>}
    {!error && <section className="card mt-6 overflow-x-auto p-6">
      {id ? <dl className="grid gap-5 sm:grid-cols-2">{[...definition.fields.map(field=>({name:field.name,label:field.label})),...(resource === "cotizaciones" ? [{name:"total",label:"Total calculado COP"}] : [])].map(field=><div key={field.name}><dt className="text-sm text-slate-500">{field.label}</dt><dd className="mt-2 whitespace-pre-wrap break-words">{field.name === "link" && row?.[field.name] ? <a href={row[field.name]!} target="_blank" rel="noreferrer" className="text-teal-800 underline">Abrir enlace</a> : display(field.name,row?.[field.name])}</dd></div>)}</dl>
        : !rows.length ? <p className="text-sm text-slate-500">No hay registros para esta consulta.</p>
        : <table className="w-full text-left text-sm"><caption className="sr-only">Registros autorizados</caption><thead><tr>{listFields.map(fieldName=>{
          const field=definition.fields.find(candidate=>candidate.name===fieldName);
          const active=sorting.sort===fieldName;
          return <th key={fieldName} scope="col" aria-sort={active ? (sorting.direction === "asc" ? "ascending" : "descending") : "none"} className="p-3">
            <Link href={listHref(fieldName)} className="inline-flex items-center gap-1 underline decoration-slate-300 underline-offset-4">{field?.label || fieldName}<span aria-hidden="true">{active ? (sorting.direction === "asc" ? "↑" : "↓") : "↕"}</span></Link>
          </th>;
        })}<th scope="col" className="p-3">Consulta</th></tr></thead><tbody>{rows.map(item=><tr key={item.id} className="border-t">{listFields.map(fieldName=><td key={fieldName} className="p-3 align-top">{listValue(fieldName,item)}</td>)}<td className="p-3"><Link href={`/${resource}/${item.id}`} className="text-teal-800 underline">Ver detalle</Link></td></tr>)}</tbody></table>}
      {!id && <Pagination base={`/${resource}`} options={{...options,status:filterStatus}} total={count || 0} extra={{...(projectFilter ? {project_id:projectFilter} : {}),...(expenseScope ? {imputacion:expenseScope} : {}),...(sorting.sort ? {sort:sorting.sort,direction:sorting.direction} : {})}} />}
    </section>}
    {id && resource === "proyectos" && <section className="card mt-6 p-6"><h2 className="font-semibold">Seguimiento del proyecto</h2><div className="mt-3 flex flex-wrap gap-5"><Link href={`/actividades?project_id=${id}`} className="inline-block text-teal-800 underline">Actividades, entregables e hitos</Link><Link href={`/seguimiento/${id}`} className="inline-block font-semibold text-teal-800 underline">Horas ejecutadas y actas →</Link><Link href={`/kanban?proyecto=${id}`} className="inline-block font-semibold text-teal-800 underline">Tablero Kanban →</Link></div><p className="mt-2 text-sm text-slate-500">Presupuesto registrado: {display("budget",row.budget)}</p>{projectSummary ? <p className="mt-2 text-sm">Gastos registrados: {projectSummary.expenses} · Avance de actividades: {projectSummary.completedItems} de {projectSummary.totalItems} finalizadas.</p> : <p role="alert" className="mt-2 text-sm text-red-700">No fue posible calcular los indicadores del proyecto.</p>}</section>}
  </>;
}
