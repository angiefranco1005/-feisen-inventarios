// Guía ISO 9001:2015 para Feisen: los documentos que conviene tener, en el orden sugerido, con
// una plantilla prellenada para cada uno. El texto [entre corchetes] es lo que cada área debe
// completar con su realidad; el asistente no deja enviar a revisión mientras quede alguno.
// `clave` se guarda en manuales.plantilla para marcar en la guía qué ya se empezó.

export const GRUPOS_GUIA = [
  { clave: 'base', titulo: 'Lo que pide la norma', detalle: 'La base del sistema: sin esto no hay certificación.' },
  { clave: 'procesos', titulo: 'Procesos de la planta', detalle: 'Cómo se trabaja en cada área. Empieza por los que más problemas dan.' },
  { clave: 'rrhh', titulo: 'Recursos Humanos', detalle: 'Cómo se vincula, forma, paga, dota y retira al personal.' },
  { clave: 'formatos', titulo: 'Formatos', detalle: 'Hojas para dejar evidencia de lo que se hace.' },
]

const p = (actividad, detalle, responsable, registro = '', extra = {}) => ({ actividad, detalle, responsable, registro, ...extra })
// Pantallazos de la app (datos ficticios) servidos desde public/manuales/
const pantallazo = archivo => ({ imagen: { url: `/manuales/${archivo}`, nombre: archivo.split('/').pop() } })

export const GUIA_ISO = [
  // ---------------- Base ----------------
  {
    clave: 'politica-calidad', grupo: 'base', tipo: 'politica', area: 'Gerencia', titulo: 'Política de calidad',
    clausula: '5.2', porque: 'La norma exige que la gerencia declare por escrito su compromiso con la calidad y lo comunique a todos.',
    responsable: 'Gerente General', dirigido: [],
    contenido: {
      proposito: 'Definir el compromiso de Feisen con la calidad de sus productos y la satisfacción de sus clientes.',
      alcance: 'Aplica a todos los procesos y a todo el personal de Feisen. Empieza a regir desde su aprobación y se revisa como mínimo una vez al año en la revisión por la dirección, hasta que se publique una versión nueva.',
      declaracion: 'En Feisen fabricamos [maquinaria liviana para construcción] confiable y durable. Nos comprometemos a cumplir los requisitos de nuestros clientes y los legales, a entregar a tiempo, a cuidar a nuestra gente y a mejorar continuamente nuestros procesos con la participación de todo el equipo.',
      compromisos: ['Entregar a tiempo al menos el [95] % de los pedidos.', 'Reducir las piezas defectuosas en fundición y mecanizado.', 'Atender todas las quejas de clientes en menos de [5] días hábiles.', 'Capacitar a todo el personal en los procedimientos de su cargo.'],
    },
  },
  {
    clave: 'manual-calidad', grupo: 'base', tipo: 'manual', area: 'Gerencia', titulo: 'Manual del sistema de gestión de calidad',
    clausula: '4.3 · 4.4', porque: 'La norma pide documentar el alcance del sistema y cómo se relacionan los procesos. El manual lo reúne en un solo lugar.',
    responsable: 'Gerente General', dirigido: [],
    contenido: {
      introduccion: 'Este manual describe cómo funciona el sistema de gestión de calidad de Feisen: qué hace la empresa, qué procesos tiene, quién responde por cada uno y qué documentos los soportan. Es la puerta de entrada al resto de manuales y procedimientos.',
      alcance: 'Aplica al diseño, fabricación (fundición, mecanizado y ensamble) y venta de [maquinaria liviana para construcción] en la planta de [Soacha]. Empieza con el pedido del cliente y termina con la entrega y el servicio posventa. [Exclusiones: si algún requisito de la norma no aplica, escríbelo aquí y explica por qué].',
      capitulos: [
        { titulo: 'Presentación de la empresa', texto: '[Historia corta de Feisen, qué fabrica, cuántas personas trabajan y quiénes son sus clientes].' },
        { titulo: 'Contexto y partes interesadas', texto: '[Qué factores externos e internos afectan a Feisen (mercado de construcción, precios del hierro y aluminio, competencia) y qué esperan los clientes, empleados, proveedores y el Estado].' },
        { titulo: 'Mapa de procesos', texto: 'Estratégicos: Gerencia. Misionales: Ventas, Fundición, Mecanizados, Ensamble y Despachos. De apoyo: Compras y Logística, Inventarios, Mantenimiento, Calidad, Recursos Humanos y Finanzas. [Ajusta según cómo trabaja hoy la planta].' },
        { titulo: 'Política y objetivos de calidad', texto: 'La política de calidad está en el documento PO-GER-001. Los objetivos que se miden son: [entregas a tiempo, piezas defectuosas, quejas de clientes]; se revisan cada [mes] en la reunión de gerencia.' },
        { titulo: 'Control de la información documentada', texto: 'Todos los documentos del sistema se crean, revisan, aprueban y publican en la app Feisen ERP (módulo Manuales). Solo la versión aprobada en la app es válida; una copia impresa es copia no controlada.' },
      ],
      definiciones: [{ termino: 'Sistema de gestión de calidad', significado: 'La forma organizada en que Feisen planea, hace, revisa y mejora su trabajo para cumplir a sus clientes.' }],
    },
  },
  {
    clave: 'control-documentos', grupo: 'base', tipo: 'procedimiento', area: 'Calidad', titulo: 'Control de documentos y registros',
    clausula: '7.5', porque: 'La norma exige controlar que todos trabajen con la versión vigente de cada documento y que los registros se conserven. Este módulo de la app ya hace casi todo: el procedimiento solo lo describe.',
    responsable: 'Jefe de Calidad', dirigido: [],
    contenido: {
      objetivo: 'Establecer cómo se crean, revisan, aprueban, publican, cambian y conservan los documentos y registros del sistema de gestión de calidad de Feisen.',
      alcance: 'Aplica a todos los manuales, procedimientos, instructivos, formatos y políticas de Feisen. Empieza cuando alguien identifica la necesidad de un documento nuevo o de un cambio y termina cuando la versión aprobada queda publicada y leída por el personal.',
      responsables: [
        { cargo: 'Jefe de área', responsabilidad: 'Elabora los documentos de su proceso y propone los cambios.' },
        { cargo: 'Jefe de Calidad', responsabilidad: 'Revisa que el documento sea claro, completo y no contradiga otros documentos.' },
        { cargo: 'Gerente General', responsabilidad: 'Aprueba los documentos y sus cambios.' },
        { cargo: 'Todo el personal', responsabilidad: 'Lee y confirma en la app los documentos de su cargo y trabaja solo con la versión vigente.' },
      ],
      definiciones: [
        { termino: 'Documento controlado', significado: 'Documento cuya versión vigente está publicada y aprobada en la app.' },
        { termino: 'Copia no controlada', significado: 'Cualquier copia impresa o descargada: puede quedar desactualizada, se usa solo como apoyo.' },
        { termino: 'Listado maestro', significado: 'Lista de todos los documentos con su versión vigente; se descarga desde la app.' },
      ],
      recursos: ['App Feisen ERP, módulo Manuales'],
      pasos: [
        p('Identificar la necesidad', 'Cualquier persona puede pedir un documento nuevo o un cambio al jefe de su área.', 'Jefe de área'),
        p('Elaborar el borrador', 'Escribir el documento en la app con el asistente guiado (o subir el archivo) y enviarlo a revisión.', 'Jefe de área', 'Borrador en la app'),
        p('¿El documento está claro y completo?', 'Revisar en la app que sea entendible, que los pasos tengan responsable y que no contradiga otros documentos.', 'Jefe de Calidad', 'Revisión en la app', { decision: true, siNo: 'Devolverlo en la app con el comentario de qué corregir; el jefe de área lo corrige y lo vuelve a enviar.' }),
        p('Aprobar el documento', 'Aprobar en la app. La versión anterior queda obsoleta automáticamente.', 'Gerente General', 'Aprobación en la app'),
        p('Comunicar y confirmar lectura', 'Cada persona de los cargos a los que va dirigido lo lee y marca «Leído y entendido» en la app.', 'Todo el personal', 'Lecturas en la app'),
        p('Revisar periódicamente', 'Cada año (o antes si cambia el proceso) revisar si el documento sigue vigente y actualizarlo.', 'Jefe de área', 'Listado maestro'),
      ],
      registros: [
        { nombre: 'Listado maestro de documentos', responsable: 'Jefe de Calidad', donde: 'App Feisen (Manuales)', tiempo: 'Indefinido' },
        { nombre: 'Historial de versiones y aprobaciones', responsable: 'Automático', donde: 'App Feisen (Manuales)', tiempo: 'Indefinido' },
        { nombre: 'Confirmaciones de lectura', responsable: 'Automático', donde: 'App Feisen (Manuales)', tiempo: 'Indefinido' },
      ],
    },
  },
  {
    clave: 'no-conforme', grupo: 'base', tipo: 'procedimiento', area: 'Calidad', titulo: 'Control del producto no conforme',
    clausula: '8.7', porque: 'La norma exige identificar y separar lo que sale malo para que no llegue al cliente por error.',
    responsable: 'Jefe de Calidad', dirigido: [],
    contenido: {
      objetivo: 'Establecer cómo se identifica, separa y decide qué hacer con el material, las piezas o las máquinas que no cumplen, para que no lleguen al cliente.',
      alcance: 'Aplica a materia prima, piezas fundidas, piezas mecanizadas y equipos ensamblados en todas las áreas. Empieza cuando alguien detecta algo que no cumple y termina cuando se decide su destino (reproceso, uso con concesión, chatarra o devolución).',
      responsables: [
        { cargo: 'Operario', responsabilidad: 'Detecta y separa lo que no cumple y avisa a su jefe.' },
        { cargo: 'Jefe de área', responsabilidad: 'Registra la no conformidad en la app y propone qué hacer.' },
        { cargo: 'Jefe de Calidad', responsabilidad: 'Decide el destino del producto y verifica el reproceso.' },
      ],
      pasos: [
        p('Detectar la no conformidad', 'Durante la producción o la inspección se encuentra una pieza o material que no cumple.', 'Operario'),
        p('Separar e identificar', 'Llevar el producto a la zona de no conformes y marcarlo con [tarjeta roja / etiqueta NO CONFORME].', 'Operario'),
        p('Registrar en la app', 'Crear la no conformidad en el módulo de Calidad con foto, cantidad y causa probable.', 'Jefe de área', 'No conformidad en la app'),
        p('¿Se puede reprocesar?', 'Evaluar si la pieza se puede corregir sin afectar su función.', 'Jefe de Calidad', 'No conformidad en la app', { decision: true, siNo: 'Darla de baja como chatarra (o devolver al proveedor si es materia prima) y registrar la salida en la app.' }),
        p('Reprocesar y verificar', 'Hacer el reproceso y volver a inspeccionar antes de liberar.', 'Jefe de área', 'No conformidad en la app'),
        p('Analizar si se repite', 'Si el mismo problema aparece [3] veces en un mes, abrir una acción correctiva.', 'Jefe de Calidad', 'Acción correctiva'),
      ],
      registros: [{ nombre: 'No conformidades', responsable: 'Jefe de área', donde: 'App Feisen (Calidad)', tiempo: 'Indefinido' }],
    },
  },
  {
    clave: 'acciones-correctivas', grupo: 'base', tipo: 'procedimiento', area: 'Calidad', titulo: 'Acciones correctivas y mejora',
    clausula: '10.2 · 10.3', porque: 'La norma pide atacar la causa de los problemas para que no se repitan, no solo apagar incendios.',
    responsable: 'Jefe de Calidad', dirigido: ['JEFE_FUNDICION', 'JEFE_MECANIZADOS', 'JEFE_ENSAMBLE', 'LOGISTICA'],
    contenido: {
      objetivo: 'Establecer cómo se analizan las causas de los problemas importantes o repetidos y cómo se toman acciones para que no vuelvan a ocurrir.',
      alcance: 'Aplica a no conformidades repetidas, quejas de clientes, hallazgos de auditoría e incumplimiento de objetivos. Empieza cuando se abre la acción y termina cuando se verifica que fue eficaz.',
      responsables: [
        { cargo: 'Jefe de Calidad', responsabilidad: 'Abre la acción, acompaña el análisis y verifica la eficacia.' },
        { cargo: 'Jefe de área', responsabilidad: 'Analiza la causa con su equipo y ejecuta las acciones.' },
        { cargo: 'Gerente General', responsabilidad: 'Asigna los recursos y hace seguimiento en la revisión por la dirección.' },
      ],
      pasos: [
        p('Abrir la acción', 'Describir el problema con datos: qué pasó, dónde, cuántas veces, desde cuándo.', 'Jefe de Calidad', '[Formato o registro de acciones correctivas]'),
        p('Contener el problema', 'Tomar una acción inmediata para que no siga pasando mientras se analiza.', 'Jefe de área'),
        p('Analizar la causa raíz', 'Usar los «5 porqués» con las personas que hacen el trabajo.', 'Jefe de área', '[Formato o registro de acciones correctivas]'),
        p('Definir y ejecutar acciones', 'Acciones que eliminen la causa, con responsable y fecha.', 'Jefe de área'),
        p('¿La acción fue eficaz?', 'Después de [1 a 3] meses verificar con datos que el problema no se repitió.', 'Jefe de Calidad', '[Formato o registro de acciones correctivas]', { decision: true, siNo: 'Volver al análisis de causa: la causa encontrada no era la raíz.' }),
        p('Cerrar y actualizar documentos', 'Si la acción cambió la forma de trabajar, actualizar el procedimiento correspondiente.', 'Jefe de Calidad'),
      ],
    },
  },
  {
    clave: 'auditoria-interna', grupo: 'base', tipo: 'procedimiento', area: 'Calidad', titulo: 'Auditoría interna',
    clausula: '9.2', porque: 'La norma exige auditar el propio sistema al menos una vez al año antes de la auditoría de certificación.',
    responsable: 'Jefe de Calidad', dirigido: [],
    contenido: {
      objetivo: 'Establecer cómo se planean y hacen las auditorías internas para comprobar que Feisen cumple sus propios procedimientos y la norma ISO 9001.',
      alcance: 'Aplica a todos los procesos del sistema de gestión. Empieza con el programa anual de auditorías y termina con el cierre de los hallazgos.',
      responsables: [
        { cargo: 'Jefe de Calidad', responsabilidad: 'Elabora el programa anual y coordina las auditorías.' },
        { cargo: 'Auditor interno', responsabilidad: 'Audita procesos distintos al suyo y reporta los hallazgos. [Persona capacitada o consultor externo].' },
        { cargo: 'Jefe de área', responsabilidad: 'Atiende la auditoría y cierra sus hallazgos.' },
      ],
      pasos: [
        p('Programar las auditorías del año', 'Definir qué procesos se auditan y en qué mes; todos al menos una vez al año.', 'Jefe de Calidad', 'Programa anual de auditoría'),
        p('Preparar la auditoría', 'Revisar los procedimientos del proceso y preparar las preguntas.', 'Auditor interno', 'Lista de verificación'),
        p('Auditar', 'Entrevistar, observar el trabajo y revisar registros. Buscar evidencias, no opiniones.', 'Auditor interno', 'Lista de verificación'),
        p('Reportar hallazgos', 'Entregar el informe con no conformidades y oportunidades de mejora.', 'Auditor interno', 'Informe de auditoría'),
        p('Cerrar hallazgos', 'Cada no conformidad abre una acción correctiva.', 'Jefe de área', 'Acción correctiva'),
      ],
    },
  },
  {
    clave: 'revision-direccion', grupo: 'base', tipo: 'procedimiento', area: 'Gerencia', titulo: 'Revisión por la dirección',
    clausula: '9.3', porque: 'La norma exige que la gerencia revise, con datos, si el sistema funciona y decida mejoras.',
    responsable: 'Gerente General', dirigido: ['JEFE_FUNDICION', 'JEFE_MECANIZADOS', 'JEFE_ENSAMBLE', 'LOGISTICA', 'RRHH'],
    contenido: {
      objetivo: 'Establecer cómo la gerencia revisa periódicamente los resultados del sistema de gestión de calidad y decide las mejoras y recursos necesarios.',
      alcance: 'Aplica a todo el sistema de gestión. Empieza con la preparación de la información y termina con el acta de decisiones y su seguimiento.',
      responsables: [
        { cargo: 'Gerente General', responsabilidad: 'Dirige la revisión y toma las decisiones.' },
        { cargo: 'Jefe de Calidad', responsabilidad: 'Prepara la información y redacta el acta.' },
        { cargo: 'Jefes de área', responsabilidad: 'Presentan los resultados de su proceso.' },
      ],
      pasos: [
        p('Preparar la información', 'Reunir: resultados de objetivos, quejas de clientes, no conformidades, auditorías, proveedores y acciones pendientes.', 'Jefe de Calidad', '[Presentación de resultados]'),
        p('Hacer la reunión', 'Cada [6 meses / año] revisar los resultados con los jefes de área.', 'Gerente General'),
        p('Decidir', 'Definir mejoras, cambios, recursos y nuevos objetivos.', 'Gerente General', 'Acta de revisión por la dirección'),
        p('Hacer seguimiento', 'Revisar el avance de las decisiones en las reuniones de gerencia.', 'Jefe de Calidad', 'Acta de revisión por la dirección'),
      ],
    },
  },
  {
    clave: 'competencia', grupo: 'base', tipo: 'procedimiento', area: 'Recursos Humanos', titulo: 'Competencia, formación y toma de conciencia',
    clausula: '7.2 · 7.3', porque: 'La norma pide demostrar que cada persona sabe hacer su trabajo y conoce los documentos de su cargo.',
    responsable: 'Coordinador de Recursos Humanos', dirigido: ['RRHH', 'JEFE_FUNDICION', 'JEFE_MECANIZADOS', 'JEFE_ENSAMBLE', 'LOGISTICA'],
    contenido: {
      objetivo: 'Establecer cómo se define lo que debe saber cada cargo, cómo se capacita al personal y cómo se verifica que la formación fue eficaz.',
      alcance: 'Aplica a todo el personal de Feisen. Empieza con el perfil del cargo y termina con la evaluación de la formación.',
      responsables: [
        { cargo: 'Coordinador de Recursos Humanos', responsabilidad: 'Mantiene los perfiles de cargo, el plan de formación y sus registros.' },
        { cargo: 'Jefe de área', responsabilidad: 'Identifica qué le falta a cada persona y entrena en el puesto.' },
      ],
      pasos: [
        p('Definir el perfil del cargo', 'Educación, experiencia y habilidades requeridas, en la ficha del cargo en la app.', 'Coordinador de Recursos Humanos', 'Ficha de cargo en la app'),
        p('Hacer la inducción', 'Al ingresar: empresa, seguridad, procedimientos del cargo (que debe confirmar como leídos en la app).', 'Coordinador de Recursos Humanos', 'Lista de asistencia a capacitación'),
        p('Entrenar en el puesto', 'El jefe o un compañero experto enseña la tarea con el instructivo.', 'Jefe de área', 'Lista de asistencia a capacitación'),
        p('¿La persona ya hace bien la tarea?', 'Observar a la persona trabajando y revisar la calidad de lo que produce.', 'Jefe de área', 'Evaluación de desempeño en la app', { decision: true, siNo: 'Repetir el entrenamiento y volver a evaluar en [1 mes].' }),
        p('Planear la formación del año', 'Con base en las evaluaciones de desempeño, programar las capacitaciones.', 'Coordinador de Recursos Humanos', '[Plan anual de formación]'),
      ],
    },
  },
  // ---------------- Procesos ----------------
  {
    clave: 'compras', grupo: 'procesos', tipo: 'procedimiento', area: 'Logística y compras', titulo: 'Compras y evaluación de proveedores',
    clausula: '8.4', porque: 'La norma exige controlar a los proveedores: lo que compramos afecta directamente la calidad de la máquina.',
    responsable: 'Coordinador de Logística', dirigido: ['LOGISTICA', 'ALMACENISTA'],
    contenido: {
      objetivo: 'Establecer cómo se solicitan, aprueban y realizan las compras, y cómo se seleccionan y evalúan los proveedores.',
      alcance: 'Aplica a todas las compras de materia prima, insumos, repuestos y servicios que afectan el producto. Empieza con el pedido interno y termina con la evaluación del proveedor.',
      responsables: [
        { cargo: 'Jefe de área', responsabilidad: 'Solicita lo que necesita con un pedido interno en la app.' },
        { cargo: 'Coordinador de Logística', responsabilidad: 'Cotiza, genera la orden de compra y evalúa a los proveedores.' },
        { cargo: 'Gerente General', responsabilidad: 'Aprueba las compras mayores a [monto].' },
      ],
      pasos: [
        p('Solicitar la compra', 'Crear el pedido interno en la app con cantidad y fecha requerida.', 'Jefe de área', 'Pedido interno en la app', pantallazo('compras/paso2-nuevo-pedido.jpg')),
        p('Cotizar', 'Pedir al menos [2] cotizaciones para compras nuevas o mayores a [monto].', 'Coordinador de Logística', 'Cotizaciones'),
        p('¿Requiere aprobación de gerencia?', 'Compras mayores a [monto] o con proveedores nuevos.', 'Coordinador de Logística', '', { decision: true, siNo: 'Generar la orden de compra directamente.' }),
        p('Generar la orden de compra', 'Crear la OC en la app y enviarla al proveedor.', 'Coordinador de Logística', 'Orden de compra en la app', pantallazo('compras/paso4-orden-compra.jpg')),
        p('Hacer seguimiento a la entrega', 'Confirmar fecha de entrega y avisar a bodega.', 'Coordinador de Logística', '', pantallazo('compras/paso5-seguimiento.jpg')),
        p('Evaluar al proveedor', 'Cada [6 meses] calificar calidad, cumplimiento y precio de los proveedores principales.', 'Coordinador de Logística', '[Evaluación de proveedores]'),
      ],
      registros: [
        { nombre: 'Pedidos internos y órdenes de compra', responsable: 'Coordinador de Logística', donde: 'App Feisen (Compras)', tiempo: 'Indefinido' },
        { nombre: 'Evaluación de proveedores', responsable: 'Coordinador de Logística', donde: '[Carpeta de compras]', tiempo: '2 años' },
      ],
    },
  },
  {
    clave: 'recepcion', grupo: 'procesos', tipo: 'procedimiento', area: 'Inventarios', titulo: 'Recepción e inspección de materia prima',
    clausula: '8.4.2 · 8.6', porque: 'Detectar el material malo en la puerta es mucho más barato que encontrarlo en una máquina terminada.',
    responsable: 'Almacenista', dirigido: ['ALMACENISTA', 'LOGISTICA'],
    contenido: {
      objetivo: 'Establecer cómo se reciben, inspeccionan y almacenan las materias primas e insumos que llegan a la planta, para que a producción solo pase material que cumple.',
      alcance: 'Aplica a toda materia prima e insumo que llega a las bodegas de Feisen. Empieza cuando el proveedor entrega el material y termina cuando queda almacenado o devuelto al proveedor.',
      responsables: [
        { cargo: 'Almacenista', responsabilidad: 'Recibe el material, verifica cantidades y lo registra en la app.' },
        { cargo: 'Jefe de Calidad', responsabilidad: 'Inspecciona el material crítico y decide si se acepta.' },
        { cargo: 'Coordinador de Logística', responsabilidad: 'Gestiona la devolución con el proveedor cuando el material no cumple.' },
      ],
      pasos: [
        p('Recibir el material', 'Pedir la remisión y buscar la orden de compra en la app.', 'Almacenista', 'Remisión del proveedor'),
        p('Verificar cantidades', 'Contar o pesar y comparar contra la orden de compra.', 'Almacenista', 'Formato de inspección de recepción'),
        p('¿El material cumple?', 'Revisar medidas, estado y certificados. [Lista de materiales críticos que siempre se inspeccionan].', 'Jefe de Calidad', 'Formato de inspección de recepción', { decision: true, siNo: 'Separar el material, marcarlo NO CONFORME, registrar la no conformidad y avisar a Logística para la devolución.' }),
        p('Registrar la entrada', 'Registrar la entrada en la app para que sume al inventario.', 'Almacenista', 'Movimiento de entrada en la app', pantallazo('compras/paso8-recibir.jpg')),
        p('Almacenar', 'Ubicarlo en su lugar, identificado.', 'Almacenista'),
      ],
      seguridad: 'Usar botas de seguridad, guantes y casco al descargar. Cargas de más de 25 kg se mueven con montacargas o entre dos personas.',
      registros: [
        { nombre: 'Formato de inspección de recepción', responsable: 'Jefe de Calidad', donde: '[Carpeta de calidad]', tiempo: '2 años' },
        { nombre: 'Movimientos de entrada', responsable: 'Almacenista', donde: 'App Feisen (Inventario)', tiempo: 'Indefinido' },
      ],
    },
  },
  {
    clave: 'fundicion', grupo: 'procesos', tipo: 'procedimiento', area: 'Fundición', titulo: 'Producción en fundición',
    clausula: '8.5.1', porque: 'La norma pide que la producción se haga en condiciones controladas: mismas instrucciones, mismos controles, mismos registros.',
    responsable: 'Jefe de Fundición', dirigido: ['JEFE_FUNDICION', 'OPERARIO'],
    contenido: {
      objetivo: 'Establecer cómo se programan, moldean, funden, desmoldean e inspeccionan las piezas fundidas en hierro y aluminio.',
      alcance: 'Aplica a todas las piezas que se funden en la planta. Empieza con la orden de moldeo y termina cuando las piezas inspeccionadas pasan a mecanizado o a bodega.',
      responsables: [
        { cargo: 'Jefe de Fundición', responsabilidad: 'Programa la producción, controla el proceso y libera las piezas.' },
        { cargo: 'Moldeador', responsabilidad: 'Prepara la arena y elabora los moldes según el instructivo.' },
        { cargo: 'Fundidor', responsabilidad: 'Prepara la carga del horno y hace la colada.' },
      ],
      recursos: ['[Horno de fundición]', 'Modelos y cajas de moldeo', 'Pirómetro', '[Instructivo de preparación de arena]'],
      pasos: [
        p('Programar la producción', 'Crear la orden de moldeo en la app según las OF pendientes.', 'Jefe de Fundición', 'Orden de moldeo en la app'),
        p('Preparar la arena y los moldes', 'Seguir el instructivo de preparación de arena y moldeo.', 'Moldeador', 'Avance de moldeo en la app'),
        p('Preparar la carga del horno', 'Pesar chatarra, lingote y aditivos según la receta.', 'Fundidor', 'Fundida en la app'),
        p('¿La temperatura de colada es la correcta?', 'Medir con el pirómetro: hierro [1.380–1.420 °C], aluminio [700–750 °C].', 'Fundidor', 'Control de temperatura de colada', { decision: true, siNo: 'Esperar o ajustar el horno; no colar fuera de rango.' }),
        p('Colar', 'Llenar los moldes de forma continua.', 'Fundidor'),
        p('Desmoldear y limpiar', 'Esperar el tiempo de enfriamiento, desmoldear, cortar sistemas de alimentación y limpiar.', 'Moldeador', 'Recogida en la app'),
        p('¿La pieza está bien?', 'Inspección visual de porosidad, rechupes y medidas críticas.', 'Jefe de Fundición', 'Recogida en la app', { decision: true, siNo: 'Separar como no conforme y registrarla; si se repite, analizar la causa.' }),
      ],
      seguridad: 'Careta, chaqueta y polainas de cuero, guantes de carnaza y botas de seguridad para fundir y colar. Nadie sin protección dentro del área de colada. Moldes y herramientas secos: el agua con metal fundido explota.',
      registros: [
        { nombre: 'Órdenes de moldeo, fundidas y recogidas', responsable: 'Jefe de Fundición', donde: 'App Feisen (Fundición)', tiempo: 'Indefinido' },
        { nombre: 'Control de temperatura de colada', responsable: 'Fundidor', donde: '[Carpeta de fundición]', tiempo: '1 año' },
      ],
    },
  },
  {
    clave: 'mecanizado', grupo: 'procesos', tipo: 'procedimiento', area: 'Mecanizados', titulo: 'Producción en mecanizado',
    clausula: '8.5.1 · 8.6', porque: 'Controlar medidas en el mecanizado evita que el problema aparezca recién en ensamble.',
    responsable: 'Jefe de Mecanizados', dirigido: ['JEFE_MECANIZADOS', 'OPERARIO'],
    contenido: {
      objetivo: 'Establecer cómo se programan, mecanizan y verifican las piezas para que cumplan las medidas de los planos.',
      alcance: 'Aplica a todas las piezas mecanizadas en la planta. Empieza cuando llegan las piezas fundidas o la barra y termina cuando las piezas verificadas pasan a ensamble o a bodega.',
      responsables: [
        { cargo: 'Jefe de Mecanizados', responsabilidad: 'Programa el trabajo, entrega planos y verifica la primera pieza.' },
        { cargo: 'Operario de mecanizado', responsabilidad: 'Mecaniza según el plano y mide las piezas.' },
      ],
      recursos: ['Planos de las piezas', 'Calibrador pie de rey', 'Micrómetro', '[Máquinas: tornos, fresadora, taladros]'],
      pasos: [
        p('Recibir el material', 'Aprobar la transferencia de piezas fundidas en la app.', 'Jefe de Mecanizados', 'Transferencia en la app'),
        p('Preparar la máquina', 'Montar herramientas y programa según el plano.', 'Operario de mecanizado'),
        p('¿La primera pieza cumple?', 'Medir todas las cotas de la primera pieza contra el plano.', 'Jefe de Mecanizados', '[Registro de primera pieza]', { decision: true, siNo: 'Ajustar la máquina y repetir la primera pieza antes de producir la serie.' }),
        p('Mecanizar la serie', 'Medir cada [10] piezas las cotas críticas.', 'Operario de mecanizado'),
        p('Registrar lo producido', 'Registrar en la app las piezas buenas y las rechazadas.', 'Operario de mecanizado', 'Registro de mecanizado en la app'),
      ],
      seguridad: 'Gafas de seguridad, botas con puntera y protección auditiva. Sin guantes, anillos ni ropa suelta cerca de piezas que giran. Guardas siempre puestas.',
      registros: [{ nombre: 'Registro de mecanizado', responsable: 'Operario de mecanizado', donde: 'App Feisen (Mecanizados)', tiempo: 'Indefinido' }],
    },
  },
  {
    clave: 'ensamble', grupo: 'procesos', tipo: 'procedimiento', area: 'Ensamble', titulo: 'Ensamble y prueba final',
    clausula: '8.5.1 · 8.6', porque: 'La prueba final es la última oportunidad de encontrar un problema antes de que lo encuentre el cliente.',
    responsable: 'Jefe de Ensamble', dirigido: ['JEFE_ENSAMBLE', 'OPERARIO'],
    contenido: {
      objetivo: 'Establecer cómo se ensamblan y prueban los equipos para entregar al cliente solo máquinas que funcionan correctamente.',
      alcance: 'Aplica a todos los equipos que se ensamblan en la planta. Empieza con la orden de ensamble y termina cuando el equipo probado queda listo para despacho.',
      responsables: [
        { cargo: 'Jefe de Ensamble', responsabilidad: 'Programa el ensamble, hace la prueba final y libera el equipo.' },
        { cargo: 'Ensamblador', responsabilidad: 'Arma el equipo según la receta y el instructivo.' },
      ],
      pasos: [
        p('Crear la orden de ensamble', 'Crear la orden en la app; el kit de piezas sale de bodega según la receta.', 'Jefe de Ensamble', 'Orden de ensamble en la app'),
        p('Ensamblar', 'Seguir el instructivo de ensamble del modelo, con los torques indicados.', 'Ensamblador'),
        p('¿El equipo pasa la prueba?', 'Encender y probar [tiempo] minutos: arranque, ruido, vibración, fugas y funciones.', 'Jefe de Ensamble', '[Protocolo de prueba final]', { decision: true, siNo: 'Corregir la falla, registrarla como no conformidad si es de una pieza, y repetir la prueba.' }),
        p('Registrar el serial', 'Asociar el serial del motor y del equipo en la app.', 'Jefe de Ensamble', 'Seriales en la app'),
        p('Liberar para despacho', 'Marcar la orden como terminada y entregar a bodega.', 'Jefe de Ensamble', 'Orden de ensamble en la app'),
      ],
      registros: [
        { nombre: 'Órdenes de ensamble y seriales', responsable: 'Jefe de Ensamble', donde: 'App Feisen (Ensamble)', tiempo: 'Indefinido' },
        { nombre: 'Protocolo de prueba final', responsable: 'Jefe de Ensamble', donde: '[Carpeta de ensamble]', tiempo: '[Tiempo de garantía + 1 año]' },
      ],
    },
  },
  {
    clave: 'ventas', grupo: 'procesos', tipo: 'procedimiento', area: 'Ventas', titulo: 'Atención de pedidos y quejas de clientes',
    clausula: '8.2 · 9.1.2', porque: 'La norma pide revisar que se puede cumplir antes de comprometerse y escuchar lo que dice el cliente.',
    responsable: 'Jefe de Ventas', dirigido: ['JEFE_VENTAS', 'COMERCIAL', 'DESPACHOS'],
    contenido: {
      objetivo: 'Establecer cómo se reciben y confirman los pedidos de los clientes y cómo se atienden sus quejas y reclamos.',
      alcance: 'Aplica a todos los pedidos y quejas de clientes. Empieza cuando el cliente pide o reclama y termina con la entrega o la respuesta al cliente.',
      responsables: [
        { cargo: 'Asesor comercial', responsabilidad: 'Recibe el pedido y crea la orden de fabricación en la app.' },
        { cargo: 'Jefe de Ventas', responsabilidad: 'Confirma fechas con producción y atiende las quejas.' },
        { cargo: 'Despachos', responsabilidad: 'Entrega los equipos y registra las entregas.' },
      ],
      pasos: [
        p('Recibir el pedido', 'Confirmar modelo, cantidad, precio, forma de pago y fecha esperada.', 'Asesor comercial', 'Orden de fabricación en la app'),
        p('¿Se puede cumplir la fecha?', 'Revisar inventario y capacidad de producción.', 'Jefe de Ventas', '', { decision: true, siNo: 'Acordar con el cliente una nueva fecha antes de confirmar.' }),
        p('Confirmar al cliente', 'Enviar la confirmación con fecha de entrega.', 'Asesor comercial'),
        p('Entregar', 'Despachar y registrar la entrega en la OF.', 'Despachos', 'Entregas en la app'),
        p('Atender quejas', 'Registrar la queja, responder en menos de [5] días hábiles y abrir acción correctiva si es grave o repetida.', 'Jefe de Ventas', '[Registro de quejas]'),
      ],
    },
  },
  {
    clave: 'mantenimiento', grupo: 'procesos', tipo: 'procedimiento', area: 'Mantenimiento', titulo: 'Mantenimiento de equipos',
    clausula: '7.1.3', porque: 'La norma pide mantener la infraestructura; una máquina parada o descalibrada produce piezas malas.',
    responsable: 'Jefe de Mantenimiento', dirigido: ['JEFE_FUNDICION', 'JEFE_MECANIZADOS', 'JEFE_ENSAMBLE'],
    contenido: {
      objetivo: 'Establecer cómo se planea y hace el mantenimiento preventivo y correctivo de los equipos de la planta.',
      alcance: 'Aplica a todos los equipos de producción registrados en la app. Empieza con el plan preventivo o el reporte de una falla y termina cuando el equipo vuelve a operar.',
      responsables: [
        { cargo: 'Jefe de Mantenimiento', responsabilidad: 'Mantiene el plan preventivo y atiende las órdenes de trabajo.' },
        { cargo: 'Jefe de área', responsabilidad: 'Reporta las fallas en la app y entrega el equipo para el mantenimiento.' },
      ],
      pasos: [
        p('Registrar los equipos y su plan', 'Crear la ficha de cada equipo con su plan preventivo en la app.', 'Jefe de Mantenimiento', 'Fichas de equipo en la app'),
        p('Hacer el preventivo', 'La app genera las órdenes 7 días antes; ejecutarlas y cerrarlas.', 'Jefe de Mantenimiento', 'Órdenes de trabajo en la app'),
        p('Reportar fallas', 'Reportar la falla en la app, indicando si el equipo quedó parado.', 'Jefe de área', 'Reporte de falla en la app'),
        p('Reparar', 'Diagnosticar, reparar y registrar repuestos y tiempos.', 'Jefe de Mantenimiento', 'Órdenes de trabajo en la app'),
        p('¿El equipo quedó funcionando bien?', 'Probar el equipo con el jefe del área antes de cerrar la orden.', 'Jefe de área', '', { decision: true, siNo: 'Dejar la orden abierta y continuar la reparación.' }),
      ],
    },
  },
  {
    clave: 'calibracion', grupo: 'procesos', tipo: 'procedimiento', area: 'Calidad', titulo: 'Control de instrumentos de medición',
    clausula: '7.1.5', porque: 'Si el calibrador mide mal, todas las inspecciones están mal. La norma exige demostrar que los instrumentos miden bien.',
    responsable: 'Jefe de Calidad', dirigido: ['JEFE_MECANIZADOS', 'JEFE_FUNDICION', 'JEFE_ENSAMBLE'],
    contenido: {
      objetivo: 'Establecer cómo se identifican, calibran o verifican y cuidan los instrumentos de medición usados para aceptar o rechazar producto.',
      alcance: 'Aplica a calibradores, micrómetros, pirómetros, básculas y demás instrumentos usados en inspección. Empieza con el inventario de instrumentos y termina con su calibración vigente.',
      responsables: [{ cargo: 'Jefe de Calidad', responsabilidad: 'Mantiene el inventario de instrumentos y programa la calibración.' }, { cargo: 'Jefe de área', responsabilidad: 'Cuida los instrumentos de su área y reporta daños.' }],
      pasos: [
        p('Inventariar los instrumentos', 'Listar cada instrumento con código, área y frecuencia de calibración.', 'Jefe de Calidad', '[Inventario de instrumentos]'),
        p('Calibrar o verificar', 'Enviar a laboratorio [acreditado] o verificar con patrones según la frecuencia.', 'Jefe de Calidad', 'Certificados de calibración'),
        p('¿El instrumento está dentro de tolerancia?', 'Revisar el certificado contra el error máximo permitido.', 'Jefe de Calidad', 'Certificados de calibración', { decision: true, siNo: 'Retirarlo de uso, marcarlo FUERA DE SERVICIO y revisar si lo medido con él desde la última calibración sigue siendo válido.' }),
        p('Identificar el estado', 'Poner etiqueta con fecha de la próxima calibración.', 'Jefe de Calidad'),
      ],
    },
  },
  {
    clave: 'instructivo-horno', grupo: 'procesos', tipo: 'instructivo', area: 'Fundición', titulo: 'Operación segura del horno de fundición',
    clausula: '8.5.1', porque: 'Es la tarea de mayor riesgo de la planta: un instructivo claro protege a las personas y la calidad de la colada.',
    responsable: 'Jefe de Fundición', dirigido: ['JEFE_FUNDICION', 'OPERARIO'],
    contenido: {
      objetivo: 'Explicar cómo se enciende, carga, opera y apaga el horno de fundición de forma segura.',
      alcance: 'Aplica al horno [tipo/identificación] del área de Fundición. Empieza con la revisión previa al encendido y termina con el apagado y la limpieza.',
      epp: ['Careta de fundición', 'Chaqueta, polainas y guantes de cuero', 'Botas de seguridad con puntera', 'Casco'],
      recursos: ['Pirómetro', 'Cucharas de colada precalentadas', 'Herramientas secas'],
      pasos: [
        p('Revisar el horno antes de encender', 'Revisar el refractario, [el sistema de enfriamiento] y que no haya humedad en el área.', 'Fundidor', 'Lista de chequeo del horno'),
        p('Encender', '[Secuencia de encendido del horno].', 'Fundidor'),
        p('Cargar el material', 'Cargar seco y precalentado, sin tubos cerrados ni recipientes que atrapen agua.', 'Fundidor'),
        p('¿Llegó a la temperatura de colada?', 'Medir con el pirómetro.', 'Fundidor', 'Control de temperatura de colada', { decision: true, siNo: 'Seguir calentando; no sacar metal fuera de rango.' }),
        p('Apagar y limpiar', '[Secuencia de apagado] y limpiar el área al terminar.', 'Fundidor'),
      ],
      seguridad: 'Nunca introducir herramientas o material húmedo. Nadie sin protección completa a menos de [3] metros del horno durante la colada. En caso de derrame, alejarse y no usar agua.',
    },
  },
  // ---------------- Recursos Humanos ----------------
  {
    clave: 'rh-seleccion', grupo: 'rrhh', tipo: 'procedimiento', area: 'Recursos Humanos', titulo: 'Selección y contratación de personal',
    clausula: '7.1.2 · 7.2', porque: 'La norma pide contar con las personas necesarias y demostrar que son competentes desde que entran. Aquí se define cómo se escoge y se vincula a alguien.',
    responsable: 'Coordinador de Recursos Humanos', dirigido: ['RRHH', 'JEFE_FUNDICION', 'JEFE_MECANIZADOS', 'JEFE_ENSAMBLE', 'JEFE_MANTENIMIENTO', 'JEFE_VENTAS', 'LOGISTICA'],
    contenido: {
      objetivo: 'Establecer cómo se solicita, selecciona y contrata al personal para que cada cargo quede ocupado por alguien que cumple su perfil y con todos los requisitos legales al día.',
      alcance: 'Aplica a todos los cargos de Feisen, de planta y administrativos. Empieza cuando un jefe de área pide una persona y termina cuando la persona firma el contrato y queda creada en la app.',
      responsables: [
        { cargo: 'Jefe de área', responsabilidad: 'Solicita la vacante, participa en la entrevista y prueba técnica y decide entre los finalistas.' },
        { cargo: 'Coordinador de Recursos Humanos', responsabilidad: 'Publica la vacante, preselecciona, verifica referencias, gestiona exámenes, afiliaciones y contrato.' },
        { cargo: 'Gerente General', responsabilidad: 'Aprueba la apertura de la vacante y el salario.' },
      ],
      definiciones: [
        { termino: 'Perfil del cargo', significado: 'Educación, experiencia, habilidades y riesgos del cargo; está en la ficha del cargo en la app (Organigrama).' },
        { termino: 'Examen médico de ingreso', significado: 'Evaluación médica ocupacional que dice si la persona es apta para el cargo, antes de empezar a trabajar.' },
      ],
      pasos: [
        p('Solicitar la vacante', 'El jefe de área explica a RRHH qué cargo necesita, por qué (reemplazo o cargo nuevo) y para cuándo.', 'Jefe de área', '[Requisición de personal]'),
        p('¿Gerencia aprueba la vacante?', 'Revisar si el cargo está en el organigrama y el presupuesto, y fijar el salario.', 'Gerente General', '', { decision: true, siNo: 'Se archiva la solicitud y se le explica al jefe de área por qué.' }),
        p('Publicar la vacante', 'Publicar en [Computrabajo / SENA / redes / referidos] con los requisitos del perfil del cargo.', 'Coordinador de Recursos Humanos'),
        p('Preseleccionar hojas de vida', 'Revisar que cumplan el perfil y llamar a los que pasan para una primera entrevista telefónica.', 'Coordinador de Recursos Humanos'),
        p('Entrevistar y hacer prueba técnica', 'Entrevista con RRHH y el jefe de área; para cargos de planta, prueba práctica en el puesto.', 'Jefe de área', '[Formato de entrevista]'),
        p('Verificar referencias', 'Llamar a mínimo [2] referencias laborales del finalista.', 'Coordinador de Recursos Humanos'),
        p('¿Es apto en el examen médico de ingreso?', 'Enviar al examen médico ocupacional de ingreso según los riesgos del cargo.', 'Coordinador de Recursos Humanos', 'Certificado de aptitud médica', { decision: true, siNo: 'Si no es apto o tiene restricciones que el cargo no permite, se continúa con el siguiente finalista.' }),
        p('Afiliar a seguridad social', 'Afiliar a EPS, pensión, ARL y caja de compensación antes del primer día de trabajo.', 'Coordinador de Recursos Humanos', 'Certificados de afiliación'),
        p('Firmar el contrato y crear al colaborador', 'Firmar el contrato y crear la ficha del colaborador en la app (Recursos Humanos › Colaboradores) con sus documentos.', 'Coordinador de Recursos Humanos', 'Ficha del colaborador en la app'),
      ],
      registros: [
        { nombre: 'Hoja de vida, contrato y documentos del colaborador', responsable: 'Coordinador de Recursos Humanos', donde: 'App Feisen (ficha del colaborador)', tiempo: 'Mientras dure el contrato + [10 años]' },
        { nombre: 'Certificado de aptitud médica', responsable: 'Coordinador de Recursos Humanos', donde: '[Historia laboral / IPS]', tiempo: '[20 años]' },
        { nombre: 'Certificados de afiliación', responsable: 'Coordinador de Recursos Humanos', donde: 'App Feisen (ficha del colaborador)', tiempo: 'Mientras dure el contrato' },
      ],
    },
  },
  {
    clave: 'rh-induccion', grupo: 'rrhh', tipo: 'procedimiento', area: 'Recursos Humanos', titulo: 'Inducción y reinducción',
    clausula: '7.2 · 7.3', porque: 'La norma exige que cada persona conozca la política de calidad, su papel y las consecuencias de no seguir los procedimientos. La inducción es donde se demuestra.',
    responsable: 'Coordinador de Recursos Humanos', dirigido: ['RRHH', 'JEFE_FUNDICION', 'JEFE_MECANIZADOS', 'JEFE_ENSAMBLE', 'JEFE_MANTENIMIENTO', 'JEFE_VENTAS', 'LOGISTICA'],
    contenido: {
      objetivo: 'Establecer cómo se recibe a cada persona nueva y cómo se refuerza cada año lo que todos deben saber de la empresa, la seguridad y su cargo.',
      alcance: 'Aplica a todo el personal nuevo y a los que cambian de cargo, y a todo el personal una vez al año (reinducción). Empieza el primer día de trabajo y termina con la evaluación del periodo de prueba.',
      responsables: [
        { cargo: 'Coordinador de Recursos Humanos', responsabilidad: 'Hace la inducción general y lleva los registros.' },
        { cargo: 'Jefe de área', responsabilidad: 'Hace la inducción en el puesto y evalúa el periodo de prueba.' },
        { cargo: 'Colaborador', responsabilidad: 'Asiste, firma la asistencia y confirma en la app que leyó los documentos de su cargo.' },
      ],
      pasos: [
        p('Hacer la inducción general', 'Primer día: historia y productos de Feisen, organigrama, horario, Reglamento Interno de Trabajo, política de calidad y seguridad y salud en el trabajo.', 'Coordinador de Recursos Humanos', 'Lista de asistencia a capacitación'),
        p('Entregar dotación y elementos de protección', 'Entregar la dotación y los EPP que exige el cargo, según el procedimiento de dotación.', 'Coordinador de Recursos Humanos', 'Entrega de dotación y EPP'),
        p('Hacer la inducción en el puesto', 'Mostrar el puesto, las máquinas, los riesgos y los procedimientos e instructivos del cargo.', 'Jefe de área', 'Lista de asistencia a capacitación'),
        p('Confirmar la lectura de los documentos del cargo', 'El colaborador lee en la app los manuales dirigidos a su cargo y marca «Leído y entendido».', 'Colaborador', 'Lecturas en la app'),
        p('¿Supera el periodo de prueba?', 'Antes de que termine el periodo de prueba, el jefe evalúa si la persona hace bien su trabajo.', 'Jefe de área', '[Evaluación del periodo de prueba]', { decision: true, siNo: 'Se termina el contrato dentro del periodo de prueba, con la asesoría de RRHH.' }),
        p('Hacer la reinducción anual', 'Una vez al año, repasar con todo el personal los cambios de la empresa, de los procedimientos y de seguridad.', 'Coordinador de Recursos Humanos', 'Lista de asistencia a capacitación'),
      ],
      registros: [
        { nombre: 'Lista de asistencia a inducción', responsable: 'Coordinador de Recursos Humanos', donde: '[Carpeta de RRHH]', tiempo: '[2 años]' },
        { nombre: 'Confirmaciones de lectura', responsable: 'Automático', donde: 'App Feisen (Manuales)', tiempo: 'Indefinido' },
      ],
    },
  },
  {
    clave: 'rh-nomina', grupo: 'rrhh', tipo: 'procedimiento', area: 'Recursos Humanos', titulo: 'Novedades de personal y nómina',
    clausula: '7.1.2', porque: 'Pagar bien y a tiempo depende de que las novedades (incapacidades, permisos, horas extra) lleguen completas y con soporte. Este documento evita los reprocesos.',
    responsable: 'Coordinador de Recursos Humanos', dirigido: ['RRHH', 'JEFE_FUNDICION', 'JEFE_MECANIZADOS', 'JEFE_ENSAMBLE', 'JEFE_MANTENIMIENTO', 'JEFE_VENTAS', 'LOGISTICA'],
    contenido: {
      objetivo: 'Establecer cómo se reportan y soportan las novedades de personal y cómo se liquida, aprueba y paga la nómina cada quincena.',
      alcance: 'Aplica a todo el personal con contrato laboral. Empieza cuando ocurre una novedad y termina con el pago y el envío de los desprendibles.',
      responsables: [
        { cargo: 'Jefe de área', responsabilidad: 'Reporta las novedades de su equipo (permisos, ausencias, horas extra, producción a destajo) con soporte.' },
        { cargo: 'Coordinador de Recursos Humanos', responsabilidad: 'Registra las novedades en la app, liquida la nómina y envía los desprendibles.' },
        { cargo: 'Gerente General', responsabilidad: 'Revisa y aprueba la nómina antes del pago.' },
      ],
      pasos: [
        p('Reportar la novedad', 'Reportar a RRHH la novedad con su soporte (incapacidad, permiso firmado, autorización de horas extra) a más tardar [el día siguiente].', 'Jefe de área'),
        p('¿El soporte es válido?', 'Revisar que el soporte esté completo y firmado (las incapacidades, expedidas por la EPS o transcritas).', 'Coordinador de Recursos Humanos', '', { decision: true, siNo: 'Se devuelve al jefe de área para que la complete; sin soporte no se paga como novedad.' }),
        p('Registrar la novedad en la app', 'Registrar la novedad en Recursos Humanos › Novedades con su soporte adjunto.', 'Coordinador de Recursos Humanos', 'Novedad en la app'),
        p('Liquidar la nómina', 'Liquidar la quincena en Recursos Humanos › Nómina: básico, novedades, destajo, deducciones.', 'Coordinador de Recursos Humanos', 'Nómina en la app'),
        p('¿Gerencia aprueba la nómina?', 'Revisar totales y novedades fuera de lo normal antes de pagar.', 'Gerente General', '', { decision: true, siNo: 'Se corrige lo observado y se vuelve a presentar.' }),
        p('Pagar y enviar desprendibles', 'Pagar por [banco] y enviar el desprendible a cada colaborador desde la app.', 'Coordinador de Recursos Humanos', 'Desprendibles enviados desde la app'),
        p('Pagar la seguridad social', 'Liquidar y pagar la planilla PILA dentro de la fecha que corresponde.', 'Coordinador de Recursos Humanos', 'Planilla PILA'),
      ],
      registros: [
        { nombre: 'Novedades con soportes', responsable: 'Coordinador de Recursos Humanos', donde: 'App Feisen (Novedades)', tiempo: 'Indefinido' },
        { nombre: 'Nómina liquidada y desprendibles', responsable: 'Coordinador de Recursos Humanos', donde: 'App Feisen (Nómina)', tiempo: 'Indefinido' },
        { nombre: 'Planillas PILA', responsable: 'Coordinador de Recursos Humanos', donde: '[Carpeta de RRHH / operador PILA]', tiempo: '[5 años]' },
      ],
    },
  },
  {
    clave: 'rh-retiro', grupo: 'rrhh', tipo: 'procedimiento', area: 'Recursos Humanos', titulo: 'Retiro de personal',
    clausula: '7.1.2', porque: 'Un retiro mal hecho trae demandas, herramientas que no vuelven y afiliaciones que se siguen pagando. Este documento deja cada paso claro.',
    responsable: 'Coordinador de Recursos Humanos', dirigido: ['RRHH'],
    contenido: {
      objetivo: 'Establecer cómo se tramita el retiro de un colaborador, por renuncia o terminación, para cumplir la ley y recuperar lo que es de la empresa.',
      alcance: 'Aplica a todo retiro de personal con contrato laboral. Empieza con la renuncia o la decisión de terminar el contrato y termina con la liquidación pagada y las desafiliaciones hechas.',
      responsables: [
        { cargo: 'Coordinador de Recursos Humanos', responsabilidad: 'Tramita el retiro, el paz y salvo, la liquidación y las desafiliaciones.' },
        { cargo: 'Jefe de área', responsabilidad: 'Recibe herramientas, dotación y elementos a cargo de la persona.' },
        { cargo: 'Gerente General', responsabilidad: 'Decide las terminaciones y aprueba la liquidación.' },
      ],
      pasos: [
        p('Recibir la renuncia o decidir la terminación', 'Recibir la renuncia por escrito, o documentar la decisión de terminar el contrato. Si es por justa causa, se sigue el debido proceso del Reglamento Interno de Trabajo (descargos).', 'Coordinador de Recursos Humanos', 'Carta de renuncia o de terminación'),
        p('Hacer el paz y salvo', 'Recoger herramientas, dotación pendiente, carné y equipos; firmar el paz y salvo con cada área.', 'Jefe de área', '[Paz y salvo]'),
        p('Ordenar el examen médico de egreso', 'Entregar la orden del examen médico ocupacional de egreso.', 'Coordinador de Recursos Humanos', 'Orden de examen de egreso'),
        p('Liquidar y pagar', 'Liquidar salarios, prestaciones y vacaciones pendientes y pagarlos al terminar el contrato.', 'Coordinador de Recursos Humanos', 'Liquidación del contrato'),
        p('Desafiliar y entregar certificados', 'Reportar el retiro a EPS, pensión, ARL y caja; entregar el certificado laboral y la carta para retiro de cesantías.', 'Coordinador de Recursos Humanos', 'Certificado laboral'),
        p('Desactivar al colaborador en la app', 'Marcar el retiro en la ficha del colaborador y desactivar su usuario de la app si tenía.', 'Coordinador de Recursos Humanos', 'Ficha del colaborador en la app'),
      ],
      registros: [
        { nombre: 'Carta de renuncia o terminación, paz y salvo y liquidación', responsable: 'Coordinador de Recursos Humanos', donde: 'App Feisen (ficha del colaborador)', tiempo: '[10 años]' },
      ],
    },
  },
  {
    clave: 'rh-dotacion', grupo: 'rrhh', tipo: 'procedimiento', area: 'Recursos Humanos', titulo: 'Entrega de dotación y elementos de protección',
    clausula: '7.1.4', porque: 'La dotación es obligación legal y los elementos de protección cuidan a la gente en una planta con metal caliente y máquinas. Hay que poder demostrar cada entrega.',
    responsable: 'Coordinador de Recursos Humanos', dirigido: ['RRHH', 'JEFE_FUNDICION', 'JEFE_MECANIZADOS', 'JEFE_ENSAMBLE', 'JEFE_MANTENIMIENTO'],
    contenido: {
      objetivo: 'Establecer cómo se entregan, registran y reponen la dotación y los elementos de protección personal de cada cargo.',
      alcance: 'Aplica a todo el personal. Empieza con la definición de qué necesita cada cargo y termina con la entrega firmada y la reposición de lo que se desgasta.',
      responsables: [
        { cargo: 'Coordinador de Recursos Humanos', responsabilidad: 'Compra, entrega y registra la dotación y los EPP.' },
        { cargo: 'Jefe de área', responsabilidad: 'Vigila que se usen y pide la reposición cuando se dañan.' },
        { cargo: 'Colaborador', responsabilidad: 'Usa y cuida lo que recibe y avisa cuando está dañado.' },
      ],
      recursos: ['Matriz de elementos de protección por cargo', 'Bodega de Administración en la app (dotación, aseo y papelería)'],
      pasos: [
        p('Definir lo que necesita cada cargo', 'Con base en los riesgos del cargo, definir la dotación y los EPP (por ejemplo careta y polainas en fundición, gafas y protección auditiva en mecanizado).', 'Coordinador de Recursos Humanos', '[Matriz de EPP por cargo]'),
        p('Entregar la dotación de ley', 'A quien gana hasta dos salarios mínimos, entregar dotación tres veces al año: [30 de abril, 31 de agosto y 20 de diciembre].', 'Coordinador de Recursos Humanos', 'Entrega de dotación y EPP'),
        p('Registrar la salida en la app', 'Registrar la salida de la bodega de Administración para que el inventario cuadre.', 'Coordinador de Recursos Humanos', 'Movimiento de salida en la app'),
        p('Firmar la entrega', 'El colaborador firma lo que recibe en el formato de entrega.', 'Colaborador', 'Entrega de dotación y EPP'),
        p('¿El elemento está en buen estado?', 'En las inspecciones de [cada mes], revisar el estado de los EPP en uso.', 'Jefe de área', '', { decision: true, siNo: 'Se repone el elemento y se registra la nueva entrega.' }),
      ],
      registros: [
        { nombre: 'Entrega de dotación y EPP firmada', responsable: 'Coordinador de Recursos Humanos', donde: '[Carpeta de RRHH]', tiempo: '[3 años]' },
        { nombre: 'Salidas de la bodega de Administración', responsable: 'Coordinador de Recursos Humanos', donde: 'App Feisen (Inventario)', tiempo: 'Indefinido' },
      ],
    },
  },
  // ---------------- Formatos ----------------
  {
    clave: 'formato-recepcion', grupo: 'formatos', tipo: 'formato', area: 'Inventarios', titulo: 'Inspección de recepción de materia prima',
    clausula: '8.6', porque: 'Es la evidencia de que el material se revisó al llegar; la pide el procedimiento de recepción.',
    responsable: 'Jefe de Calidad', dirigido: ['ALMACENISTA'],
    contenido: {
      proposito: 'Registrar la inspección de cada lote de materia prima que llega. Lo llena el Jefe de Calidad o el Almacenista cada vez que se recibe material crítico.',
      encabezado: ['Fecha', 'Proveedor', 'N.º de orden de compra', 'Remisión'],
      columnas: [{ nombre: 'Material' }, { nombre: 'Cantidad pedida' }, { nombre: 'Cantidad recibida' }, { nombre: 'Estado / medidas' }, { nombre: 'Cumple (Sí/No)' }, { nombre: 'Observación' }],
      filas: '12',
      instrucciones: ['Llenar un formato por cada remisión.', 'Si algo no cumple, escribir el motivo en Observación y avisar a Logística.'],
      firmas: ['Recibió (Almacenista)', 'Inspeccionó (Jefe de Calidad)'],
    },
  },
  {
    clave: 'formato-temperatura', grupo: 'formatos', tipo: 'formato', area: 'Fundición', titulo: 'Control de temperatura de colada',
    clausula: '8.5.1', porque: 'Demuestra que cada colada se hizo dentro del rango de temperatura definido.',
    responsable: 'Jefe de Fundición', dirigido: ['JEFE_FUNDICION'],
    contenido: {
      proposito: 'Registrar la temperatura de cada colada. Lo llena el fundidor en cada fundida.',
      encabezado: ['Fecha', 'Turno', 'Metal (hierro / aluminio)', 'Fundidor'],
      columnas: [{ nombre: 'Hora' }, { nombre: 'N.º de colada' }, { nombre: 'Temperatura (°C)' }, { nombre: 'Dentro de rango (Sí/No)' }, { nombre: 'Moldes llenados' }, { nombre: 'Observación' }],
      filas: '15',
      instrucciones: ['Rango hierro: [1.380–1.420 °C]. Rango aluminio: [700–750 °C].', 'Si está fuera de rango, no colar y avisar al Jefe de Fundición.'],
      firmas: ['Fundidor', 'Jefe de Fundición'],
    },
  },
  {
    clave: 'formato-asistencia', grupo: 'formatos', tipo: 'formato', area: 'Recursos Humanos', titulo: 'Lista de asistencia a capacitación',
    clausula: '7.2', porque: 'Es la evidencia de la formación que pide la norma (y la que piden en una auditoría de seguridad y salud en el trabajo).',
    responsable: 'Coordinador de Recursos Humanos', dirigido: ['RRHH'],
    contenido: {
      proposito: 'Registrar quién asistió a cada capacitación, inducción o charla. Lo llena quien dicta la capacitación.',
      encabezado: ['Fecha', 'Tema', 'Capacitador', 'Duración (horas)'],
      columnas: [{ nombre: 'Nombre' }, { nombre: 'Cédula' }, { nombre: 'Cargo' }, { nombre: 'Firma' }],
      filas: '20',
      instrucciones: ['Cada asistente firma personalmente.', 'Adjuntar la evaluación de la capacitación si se hizo.'],
      firmas: ['Capacitador', 'Coordinador de Recursos Humanos'],
    },
  },
  {
    clave: 'formato-dotacion', grupo: 'formatos', tipo: 'formato', area: 'Recursos Humanos', titulo: 'Entrega de dotación y elementos de protección',
    clausula: '7.1.4', porque: 'Es la evidencia de que cada persona recibió su dotación y sus EPP; la pide el procedimiento de dotación y cualquier inspección de seguridad.',
    responsable: 'Coordinador de Recursos Humanos', dirigido: ['RRHH'],
    contenido: {
      proposito: 'Registrar cada entrega de dotación o de elementos de protección personal. Lo llena RRHH y lo firma quien recibe.',
      encabezado: ['Fecha', 'Colaborador', 'Cédula', 'Cargo', 'Tipo de entrega (dotación de ley / EPP / reposición)'],
      columnas: [{ nombre: 'Elemento' }, { nombre: 'Talla' }, { nombre: 'Cantidad' }, { nombre: 'Motivo' }, { nombre: 'Firma de recibido' }],
      filas: '10',
      instrucciones: ['Un formato por colaborador y por entrega.', 'Si es reposición, escribir en Motivo qué pasó con el elemento anterior.'],
      firmas: ['Entregó (Recursos Humanos)', 'Recibió (Colaborador)'],
    },
  },
]
