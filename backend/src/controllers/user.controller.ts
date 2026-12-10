import type { RequestHandler } from 'express';
import { AppError } from '../utils/apperror';
import * as schema from '../validators/user.validator';
import * as service from '../services/user.service';

export const createUser: RequestHandler = async (req, res) => {
    const user = await service.createUser(req.identity!, schema.createUserSchema.parse(req.body));
    res.status(201).json({ error: null, data: user });
};

export const validateUserCreation: RequestHandler = async (req, res) => {
    await service.validateUserCreation(req.identity!, schema.createUserSchema.parse(req.body));
    res.json({ error: null, data: null });
};

export const listUsers: RequestHandler = async (req, res) => {
    const result = await service.listUsers(req.identity!, schema.listUsersSchema.parse(req.query));
    res.json({ error: null, ...result });
};

export const getUser: RequestHandler = async (req, res) => {
    res.json({ error: null, data: await service.getUser(req.identity!, schema.userIdSchema.parse(req.params).id) });
};

export const authorizeUserChange: RequestHandler = async (req, res, next) => {
    await service.checkEdit(req.identity!, schema.userIdSchema.parse(req.params).id);
    next();
};

export const updateUser: RequestHandler = async (req, res) => {
    const { id } = schema.userIdSchema.parse(req.params);
    const { access, ...fields } = req.body ?? {};
    let requestedAccess: unknown = access;
    if (typeof access === 'string' && req.is('multipart/form-data')) {
        try {
            requestedAccess = JSON.parse(access);
        } catch {
            throw new AppError('Invalid request fields');
        }
    }
    const data = schema.updateUserSchema.parse(fields);
    const changes = requestedAccess === undefined ? undefined : schema.updateAccessSchema.parse(requestedAccess);
    res.json({ error: null, data: await service.updateProfile(req.identity!, id, data, req.file, changes) });
};

export const status = (active: boolean): RequestHandler => async (req, res) => {
    await service.setActive(req.identity!, schema.userIdSchema.parse(req.params).id, active);
    res.json({ error: null, data: null });
};

export const role: RequestHandler = async (req, res) => {
    const changes = schema.roleSchema.parse(req.body);
    await service.changeRole(req.identity!, schema.userIdSchema.parse(req.params).id, changes);
    res.json({ error: null, data: null });
};

export const transfer: RequestHandler = async (req, res) => {
    const { sectorId } = schema.sectorIdSchema.parse(req.body);
    await service.transfer(req.identity!, schema.userIdSchema.parse(req.params).id, sectorId);
    res.json({ error: null, data: null });
};

export const sectors: RequestHandler = async (req, res) => {
    const { sectorIds } = schema.assignmentsSchema.parse(req.body);
    await service.assignSectors(req.identity!, schema.userIdSchema.parse(req.params).id, sectorIds);
    res.json({ error: null, data: null });
};

export const permissions: RequestHandler = async (req, res) => {
    const { permissions } = schema.permissionsSchema.parse(req.body);
    await service.grantPermissions(req.identity!, schema.userIdSchema.parse(req.params).id, permissions);
    res.json({ error: null, data: null });
};

export const issue: RequestHandler = async (req, res) => {
    const code = await service.issueCredential(req.identity!, schema.userIdSchema.parse(req.params).id);
    res.status(201).json({ error: null, data: code });
};
