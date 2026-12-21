import { ProductDetailService } from './product-detail.service';

describe('ProductDetailService.search ammunition manufacturer', () => {
  let service: ProductDetailService;
  let weaponFindMany: jest.Mock;
  let ammunitionFindMany: jest.Mock;

  beforeEach(() => {
    weaponFindMany = jest.fn().mockResolvedValue([]);
    ammunitionFindMany = jest.fn().mockResolvedValue([
      { id: 8, manufacturer: 'Xưởng A', recordType: 'ammunition' },
    ]);
    service = new ProductDetailService({
      productDetail: { findMany: weaponFindMany },
      ammunition: { findMany: ammunitionFindMany },
    } as any);
  });

  it('searches ammunition manufacturer from the quick-search field', async () => {
    await expect(
      service.search('Xưởng A', 'manufacturer'),
    ).resolves.toMatchObject([{ manufacturer: 'Xưởng A' }]);

    expect(weaponFindMany).not.toHaveBeenCalled();
    expect(ammunitionFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          AND: [
            {
              manufacturer: {
                contains: 'Xưởng A',
                mode: 'insensitive',
              },
            },
          ],
        },
      }),
    );
  });

  it('searches ammunition manufacturer from advanced filters', async () => {
    await service.search(undefined, undefined, {
      manufacturer: 'Xưởng A',
    });

    expect(weaponFindMany).not.toHaveBeenCalled();
    expect(ammunitionFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          AND: [
            {
              manufacturer: {
                contains: 'Xưởng A',
                mode: 'insensitive',
              },
            },
          ],
        },
      }),
    );
  });
});
