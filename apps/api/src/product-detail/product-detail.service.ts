import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '@prisma/client';

type ProductDetailSearchFilters = {
	product?: string;
	categoryId?: string;
	serialNumber?: string;
	warehouseId?: string;
	status?: string;
	owner?: string;
	rank?: string;
	position?: string;
	department?: string;
	militaryEquipment?: string;
	level?: string;
	importOrder?: string;
	receivedDateFrom?: string;
	receivedDateTo?: string;
	type?: string;
	batch?: string;
	productionYear?: string;
	manufacturer?: string;
};

@Injectable()
export class ProductDetailService {


constructor(
 private prisma:PrismaService
){}



findAll(){

return this.prisma.productDetail.findMany({

where:{
 status:"AVAILABLE"
},


include:{


product:true


},


orderBy:{
 id:"desc"
}


});


}


	async search(query?: string, field?: string, filters: ProductDetailSearchFilters = {}) {
	const value = query?.trim();
	const type = filters.type?.trim() || 'all';
	if (!['all', 'weapon', 'ammunition'].includes(type)) {
		throw new BadRequestException('Loại Tìm kiếm không hợp lệ');
	}
	const where: Prisma.ProductDetailWhereInput = value
			? field === 'serial'
				? { serialNumber: { contains: value, mode: 'insensitive' } }
				: field === 'owner'
					? {
							OR: [
								{ owner: { fullName: { contains: value, mode: 'insensitive' } } },
								{ registrations: { some: { owner: { fullName: { contains: value, mode: 'insensitive' } } } } },
							],
						}
					: field === 'manufacturer'
						? {}
					: { product: { name: { contains: value, mode: 'insensitive' } } }
			: {};

		const conditions: Prisma.ProductDetailWhereInput[] = Object.keys(where).length ? [where] : [];
		const contains = (text: string) => ({ contains: text.trim(), mode: 'insensitive' as const });

		if (filters.product?.trim()) {
			conditions.push({ product: { name: contains(filters.product) } });
		}
		if (filters.categoryId?.trim()) {
			const categoryId = Number(filters.categoryId);
			if (!Number.isInteger(categoryId) || categoryId <= 0) {
				throw new BadRequestException('Danh mục không hợp lệ');
			}
			conditions.push({ product: { categoryId } });
		}
		if (filters.serialNumber?.trim()) {
			conditions.push({ serialNumber: contains(filters.serialNumber) });
		}
		if (filters.warehouseId?.trim()) {
			const warehouseId = Number(filters.warehouseId);
			if (!Number.isInteger(warehouseId) || warehouseId <= 0) {
				throw new BadRequestException('Đầu mối không hợp lệ');
			}
			conditions.push({ warehouseId });
		}
		if (filters.status?.trim()) {
			conditions.push({ status: filters.status.trim() });
		}
		if (filters.owner?.trim()) {
			const owner = contains(filters.owner);
			conditions.push({
				OR: [
					{ ownerName: owner },
					{ owner: { fullName: owner } },
					{ registrations: { some: { owner: { fullName: owner } } } },
				],
			});
		}
		if (filters.rank?.trim()) {
			const rank = contains(filters.rank);
			conditions.push({
				OR: [
					{ owner: { rank } },
					{ registrations: { some: { owner: { rank } } } },
				],
			});
		}
		if (filters.position?.trim()) {
			const position = contains(filters.position);
			conditions.push({
				OR: [
					{ position },
					{ owner: { position } },
					{ registrations: { some: { owner: { position } } } },
				],
			});
		}
		if (filters.department?.trim()) {
			const department = contains(filters.department);
			conditions.push({
				OR: [
					{ owner: { department } },
					{ registrations: { some: { owner: { department } } } },
				],
			});
		}
		if (filters.militaryEquipment?.trim()) {
			conditions.push({ militaryEquipment: contains(filters.militaryEquipment) });
		}
		if (filters.level?.trim()) {
			conditions.push({ level: contains(filters.level) });
		}
		if (filters.importOrder?.trim()) {
			conditions.push({ importOrder: contains(filters.importOrder) });
		}

		const receivedDateFrom = filters.receivedDateFrom?.trim()
			? new Date(`${filters.receivedDateFrom.trim()}T00:00:00.000Z`)
			: undefined;
		const receivedDateTo = filters.receivedDateTo?.trim()
			? new Date(`${filters.receivedDateTo.trim()}T23:59:59.999Z`)
			: undefined;
		if (
			(receivedDateFrom && Number.isNaN(receivedDateFrom.getTime())) ||
			(receivedDateTo && Number.isNaN(receivedDateTo.getTime()))
		) {
			throw new BadRequestException('Ngày tiếp nhận không hợp lệ');
		}
		if (receivedDateFrom && receivedDateTo && receivedDateFrom > receivedDateTo) {
			throw new BadRequestException('Khoảng ngày tiếp nhận không hợp lệ');
		}
		if (receivedDateFrom || receivedDateTo) {
			conditions.push({
				receivedDate: {
					...(receivedDateFrom ? { gte: receivedDateFrom } : {}),
					...(receivedDateTo ? { lte: receivedDateTo } : {}),
				},
			});
		}

	const weaponSearch = type !== 'ammunition' &&
		field !== 'manufacturer' &&
		!filters.manufacturer?.trim()
		? this.prisma.productDetail.findMany({
		where: conditions.length ? { AND: conditions } : {},
		include: {
			product: { select: { id: true, name: true, unit: true, category: { select: { name: true } } } },
			warehouse: { select: { id: true, name: true } },
			owner: { select: { id: true, fullName: true, rank: true, position: true, department: true } },
			registrations: {
				orderBy: { registeredAt: 'desc' },
				take: 1,
				include: {
					owner: { select: { fullName: true, rank: true, position: true, department: true } },
				},
			},
		},
		orderBy: { id: 'desc' },
	})
		: Promise.resolve([]);

	const ammunitionConditions: Prisma.AmmunitionWhereInput[] = [];
	let ammunitionMatchesFilters = true;
	if (type !== 'weapon') {
		if (filters.serialNumber?.trim()) {
			ammunitionMatchesFilters = false;
		}
		if (filters.product?.trim()) {
			ammunitionConditions.push({ product: { name: contains(filters.product) } });
		}
		if (filters.categoryId?.trim()) {
			const categoryId = Number(filters.categoryId);
			ammunitionConditions.push({ product: { categoryId } });
		}
		if (filters.warehouseId?.trim()) {
			const warehouseId = Number(filters.warehouseId);
			ammunitionConditions.push({ warehouseId });
		}
		if (filters.batch?.trim()) {
			ammunitionConditions.push({ batch: contains(filters.batch) });
		}
		if (filters.productionYear?.trim()) {
			const productionYear = Number(filters.productionYear);
			if (!Number.isInteger(productionYear)) {
				throw new BadRequestException('Năm sản xuất không hợp lệ');
			}
			ammunitionConditions.push({ productionYear });
		}
		if (filters.manufacturer?.trim()) {
			ammunitionConditions.push({ manufacturer: contains(filters.manufacturer) });
		}
		if (value && field === 'owner') {
			ammunitionMatchesFilters = false;
		} else if (value && field === 'serial') {
			ammunitionConditions.push({ batch: contains(value) });
		} else if (value && field === 'manufacturer') {
			ammunitionConditions.push({ manufacturer: contains(value) });
		} else if (value) {
			ammunitionConditions.push({ product: { name: contains(value) } });
		}
		if (
			filters.status?.trim() ||
			filters.owner?.trim() ||
			filters.rank?.trim() ||
			filters.position?.trim() ||
			filters.department?.trim() ||
			filters.militaryEquipment?.trim() ||
			filters.level?.trim() ||
			filters.importOrder?.trim() ||
			filters.receivedDateFrom?.trim() ||
			filters.receivedDateTo?.trim()
		) {
			ammunitionMatchesFilters = false;
		}
	}

	const ammunitionSearch = type !== 'weapon' && ammunitionMatchesFilters
		? this.prisma.ammunition.findMany({
			where: ammunitionConditions.length ? { AND: ammunitionConditions } : {},
			include: {
				product: { select: { id: true, name: true, unit: true, category: { select: { name: true } } } },
				warehouse: { select: { id: true, name: true } },
			},
			orderBy: { id: 'desc' },
		})
		: Promise.resolve([]);

	const [weapons, ammunition] = await Promise.all([weaponSearch, ammunitionSearch]);
	return [
		...weapons.map((item) => ({ ...item, recordType: 'weapon' as const })),
		...ammunition.map((item) => ({ ...item, recordType: 'ammunition' as const })),
	];
}
}