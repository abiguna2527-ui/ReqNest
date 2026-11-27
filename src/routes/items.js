const itemFields = {
  name: { type: 'string', minLength: 1 },
  description: { type: 'string' },
  status: { type: 'string', minLength: 1 }
};

const itemBodySchema = {
  type: 'object',
  properties: itemFields,
  required: ['name', 'description', 'status'],
  additionalProperties: false
};

const idParamsSchema = {
  type: 'object',
  properties: {
    id: { type: 'string', pattern: '^[1-9]\\d*$' }
  },
  required: ['id'],
  additionalProperties: false
};

async function itemRoutes(fastify) {
  const serializeItem = (row) => ({
    id: Number(row.id),
    name: row.name,
    description: row.description,
    status: row.status
  });

  // Return all records from PostgreSQL, optionally filtered by name.
  fastify.get('/items', {
    schema: {
      querystring: {
        type: 'object',
        properties: { name: { type: 'string' } },
        additionalProperties: false
      }
    }
  }, async (request, reply) => {
    const { name } = request.query;
    const result = await fastify.db.query(
      `SELECT id, name, description, status
       FROM items
       WHERE $1::text IS NULL OR name ILIKE '%' || $1 || '%'
       ORDER BY id`,
      [name || null]
    );
    const data = result.rows.map(serializeItem);

    return reply.type('application/json').send({
      success: true,
      count: data.length,
      data
    });
  });

  // Return one record by its numeric ID.
  fastify.get('/items/:id', { schema: { params: idParamsSchema } }, async (request, reply) => {
    const result = await fastify.db.query(
      'SELECT id, name, description, status FROM items WHERE id = $1',
      [Number(request.params.id)]
    );
    if (result.rowCount === 0) {
      return reply.code(404).type('application/json').send({
        success: false,
        message: 'Item not found.'
      });
    }

    return reply.type('application/json').send({
      success: true,
      data: serializeItem(result.rows[0])
    });
  });

  // Add a record. PostgreSQL assigns its identity ID.
  fastify.post('/items', { schema: { body: itemBodySchema } }, async (request, reply) => {
    const { name, description, status } = request.body;
    const result = await fastify.db.query(
      `INSERT INTO items (name, description, status)
       VALUES ($1, $2, $3)
       RETURNING id, name, description, status`,
      [name, description, status]
    );

    return reply.code(201).type('application/json').send({
      success: true,
      message: 'Item created successfully.',
      data: serializeItem(result.rows[0])
    });
  });

  // Replace every editable field on an existing record.
  fastify.put('/items/:id', {
    schema: { params: idParamsSchema, body: itemBodySchema }
  }, async (request, reply) => {
    const { name, description, status } = request.body;
    const result = await fastify.db.query(
      `UPDATE items
       SET name = $1, description = $2, status = $3
       WHERE id = $4
       RETURNING id, name, description, status`,
      [name, description, status, Number(request.params.id)]
    );
    if (result.rowCount === 0) {
      return reply.code(404).type('application/json').send({
        success: false,
        message: 'Item not found.'
      });
    }

    return reply.type('application/json').send({
      success: true,
      message: 'Item replaced successfully.',
      data: serializeItem(result.rows[0])
    });
  });

  // Update only the supplied editable fields.
  fastify.patch('/items/:id', {
    schema: {
      params: idParamsSchema,
      body: {
        type: 'object',
        properties: itemFields,
        minProperties: 1,
        additionalProperties: false
      }
    }
  }, async (request, reply) => {
    const columnNames = {
      name: 'name',
      description: 'description',
      status: 'status'
    };
    const fields = Object.keys(request.body);
    const values = fields.map((field) => request.body[field]);
    const assignments = fields.map(
      (field, index) => `${columnNames[field]} = $${index + 1}`
    );
    values.push(Number(request.params.id));

    const result = await fastify.db.query(
      `UPDATE items
       SET ${assignments.join(', ')}
       WHERE id = $${values.length}
       RETURNING id, name, description, status`,
      values
    );
    if (result.rowCount === 0) {
      return reply.code(404).type('application/json').send({
        success: false,
        message: 'Item not found.'
      });
    }

    return reply.type('application/json').send({
      success: true,
      message: 'Item updated successfully.',
      data: serializeItem(result.rows[0])
    });
  });

  // Remove a record and return a confirmation response.
  fastify.delete('/items/:id', { schema: { params: idParamsSchema } }, async (request, reply) => {
    const result = await fastify.db.query(
      'DELETE FROM items WHERE id = $1 RETURNING id, name, description, status',
      [Number(request.params.id)]
    );
    if (result.rowCount === 0) {
      return reply.code(404).type('application/json').send({
        success: false,
        message: 'Item not found.'
      });
    }

    return reply.code(200).type('application/json').send({
      success: true,
      message: 'Item deleted successfully.',
      data: serializeItem(result.rows[0])
    });
  });
}

module.exports = itemRoutes;
