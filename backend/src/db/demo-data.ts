// Historical catalog used by repair-demo-move-dates.ts to recognize the legacy fixture.
export const demoCategories = ["Alimentos", "Bebidas", "Higiene e Beleza", "Limpeza"];

// Prices are in cents. Quantity is the initial stock before withdrawals.
export const demoProducts = [
    { name: 'Arroz 5kg', categoryIndex: 0, unitPrice: 2490, unitType: 'un' as const, quantity: '50', minimumQuantity: '10', maximumQuantity: '100', outTotal: 15 },
    { name: 'Feijão 1kg', categoryIndex: 0, unitPrice: 799, unitType: 'un' as const, quantity: '30', minimumQuantity: '5', maximumQuantity: '60', outTotal: 26 },
    { name: 'Macarrão 500g', categoryIndex: 0, unitPrice: 450, unitType: 'un' as const, quantity: '60', minimumQuantity: '15', maximumQuantity: '120', outTotal: 22 },
    { name: 'Café Torrado 500g', categoryIndex: 0, unitPrice: 1890, unitType: 'un' as const, quantity: '35', minimumQuantity: '10', maximumQuantity: '80', outTotal: 29 },
    { name: 'Açúcar Cristal 1kg', categoryIndex: 0, unitPrice: 499, unitType: 'un' as const, quantity: '75', minimumQuantity: '20', maximumQuantity: '150', outTotal: 30 },
    { name: 'Óleo de Soja 900ml', categoryIndex: 0, unitPrice: 799, unitType: 'un' as const, quantity: '55', minimumQuantity: '15', maximumQuantity: '120', outTotal: 18 },
    { name: 'Farinha de Trigo 1kg', categoryIndex: 0, unitPrice: 549, unitType: 'un' as const, quantity: '40', minimumQuantity: '10', maximumQuantity: '100', outTotal: 0 },
    { name: 'Sal Refinado 1kg', categoryIndex: 0, unitPrice: 299, unitType: 'un' as const, quantity: '65', minimumQuantity: '15', maximumQuantity: '120', outTotal: 12 },
    { name: 'Leite Condensado 395g', categoryIndex: 0, unitPrice: 699, unitType: 'un' as const, quantity: '38', minimumQuantity: '12', maximumQuantity: '80', outTotal: 31 },
    { name: 'Molho de Tomate 300g', categoryIndex: 0, unitPrice: 349, unitType: 'un' as const, quantity: '85', minimumQuantity: '20', maximumQuantity: '150', outTotal: 40 },
    { name: 'Biscoito Recheado 140g', categoryIndex: 0, unitPrice: 399, unitType: 'un' as const, quantity: '100', minimumQuantity: '25', maximumQuantity: '200', outTotal: 35 },
    { name: 'Achocolatado 400g', categoryIndex: 0, unitPrice: 1090, unitType: 'un' as const, quantity: '45', minimumQuantity: '15', maximumQuantity: '100', outTotal: 35 },
    { name: 'Aveia em Flocos 500g', categoryIndex: 0, unitPrice: 899, unitType: 'un' as const, quantity: '30', minimumQuantity: '8', maximumQuantity: '70', outTotal: 10 },
    { name: 'Água Mineral 500ml', categoryIndex: 1, unitPrice: 150, unitType: 'un' as const, quantity: '120', minimumQuantity: '24', maximumQuantity: '200', outTotal: 30 },
    { name: 'Refrigerante 2L', categoryIndex: 1, unitPrice: 699, unitType: 'un' as const, quantity: '48', minimumQuantity: '12', maximumQuantity: '100', outTotal: 39 },
    { name: 'Suco de Uva 1L', categoryIndex: 1, unitPrice: 1090, unitType: 'un' as const, quantity: '55', minimumQuantity: '15', maximumQuantity: '100', outTotal: 20 },
    { name: 'Suco de Laranja 1L', categoryIndex: 1, unitPrice: 999, unitType: 'un' as const, quantity: '60', minimumQuantity: '15', maximumQuantity: '120', outTotal: 25 },
    { name: 'Leite Integral 1L', categoryIndex: 1, unitPrice: 599, unitType: 'un' as const, quantity: '80', minimumQuantity: '20', maximumQuantity: '160', outTotal: 65 },
    { name: 'Leite Desnatado 1L', categoryIndex: 1, unitPrice: 649, unitType: 'un' as const, quantity: '45', minimumQuantity: '12', maximumQuantity: '100', outTotal: 18 },
    { name: 'Água com Gás 500ml', categoryIndex: 1, unitPrice: 249, unitType: 'un' as const, quantity: '70', minimumQuantity: '20', maximumQuantity: '150', outTotal: 0 },
    { name: 'Refrigerante Lata 350ml', categoryIndex: 1, unitPrice: 449, unitType: 'un' as const, quantity: '120', minimumQuantity: '30', maximumQuantity: '240', outTotal: 50 },
    { name: 'Energético 250ml', categoryIndex: 1, unitPrice: 899, unitType: 'un' as const, quantity: '40', minimumQuantity: '10', maximumQuantity: '100', outTotal: 34 },
    { name: 'Chá Gelado 1,5L', categoryIndex: 1, unitPrice: 799, unitType: 'un' as const, quantity: '50', minimumQuantity: '12', maximumQuantity: '100', outTotal: 16 },
    { name: 'Água de Coco 1L', categoryIndex: 1, unitPrice: 1190, unitType: 'un' as const, quantity: '38', minimumQuantity: '10', maximumQuantity: '80', outTotal: 12 },
    { name: 'Bebida Isotônica 500ml', categoryIndex: 1, unitPrice: 699, unitType: 'un' as const, quantity: '52', minimumQuantity: '15', maximumQuantity: '110', outTotal: 42 },
    { name: 'Bebida Láctea Chocolate 200ml', categoryIndex: 1, unitPrice: 399, unitType: 'un' as const, quantity: '90', minimumQuantity: '20', maximumQuantity: '180', outTotal: 35 },
    { name: 'Sabonete em Barra', categoryIndex: 2, unitPrice: 299, unitType: 'un' as const, quantity: '80', minimumQuantity: '20', maximumQuantity: '150', outTotal: 20 },
    { name: 'Shampoo 400ml', categoryIndex: 2, unitPrice: 1290, unitType: 'un' as const, quantity: '25', minimumQuantity: '10', maximumQuantity: '60', outTotal: 0 },
    { name: 'Creme Dental 90g', categoryIndex: 2, unitPrice: 799, unitType: 'un' as const, quantity: '65', minimumQuantity: '15', maximumQuantity: '130', outTotal: 25 },
    { name: 'Escova Dental Macia', categoryIndex: 2, unitPrice: 999, unitType: 'un' as const, quantity: '55', minimumQuantity: '12', maximumQuantity: '110', outTotal: 18 },
    { name: 'Desodorante Aerosol 150ml', categoryIndex: 2, unitPrice: 1490, unitType: 'un' as const, quantity: '48', minimumQuantity: '15', maximumQuantity: '100', outTotal: 39 },
    { name: 'Condicionador 400ml', categoryIndex: 2, unitPrice: 1590, unitType: 'un' as const, quantity: '35', minimumQuantity: '10', maximumQuantity: '80', outTotal: 0 },
    { name: 'Papel Higiênico 12 Rolos', categoryIndex: 2, unitPrice: 2290, unitType: 'un' as const, quantity: '60', minimumQuantity: '15', maximumQuantity: '120', outTotal: 20 },
    { name: 'Fio Dental 50m', categoryIndex: 2, unitPrice: 690, unitType: 'un' as const, quantity: '45', minimumQuantity: '10', maximumQuantity: '90', outTotal: 15 },
    { name: 'Protetor Solar FPS 50', categoryIndex: 2, unitPrice: 4590, unitType: 'un' as const, quantity: '28', minimumQuantity: '8', maximumQuantity: '60', outTotal: 23 },
    { name: 'Algodão Hidrófilo 100g', categoryIndex: 2, unitPrice: 899, unitType: 'un' as const, quantity: '50', minimumQuantity: '12', maximumQuantity: '100', outTotal: 14 },
    { name: 'Lenço Umedecido 48 Unidades', categoryIndex: 2, unitPrice: 1290, unitType: 'un' as const, quantity: '75', minimumQuantity: '20', maximumQuantity: '150', outTotal: 30 },
    { name: 'Enxaguante Bucal 250ml', categoryIndex: 2, unitPrice: 1190, unitType: 'un' as const, quantity: '58', minimumQuantity: '15', maximumQuantity: '120', outTotal: 47 },
    { name: 'Hidratante Corporal 200ml', categoryIndex: 2, unitPrice: 1890, unitType: 'un' as const, quantity: '40', minimumQuantity: '10', maximumQuantity: '90', outTotal: 12 },
    { name: 'Detergente 500ml', categoryIndex: 3, unitPrice: 249, unitType: 'un' as const, quantity: '60', minimumQuantity: '15', maximumQuantity: '120', outTotal: 49 },
    { name: 'Água Sanitária 1L', categoryIndex: 3, unitPrice: 399, unitType: 'un' as const, quantity: '20', minimumQuantity: '8', maximumQuantity: '50', outTotal: 0 },
    { name: 'Desinfetante 2L', categoryIndex: 3, unitPrice: 890, unitType: 'un' as const, quantity: '70', minimumQuantity: '20', maximumQuantity: '140', outTotal: 25 },
    { name: 'Sabão em Pó 1kg', categoryIndex: 3, unitPrice: 1390, unitType: 'un' as const, quantity: '55', minimumQuantity: '15', maximumQuantity: '120', outTotal: 45 },
    { name: 'Amaciante 2L', categoryIndex: 3, unitPrice: 1590, unitType: 'un' as const, quantity: '48', minimumQuantity: '12', maximumQuantity: '100', outTotal: 20 },
    { name: 'Limpador Multiuso 500ml', categoryIndex: 3, unitPrice: 699, unitType: 'un' as const, quantity: '80', minimumQuantity: '20', maximumQuantity: '150', outTotal: 32 },
    { name: 'Lustra Móveis 200ml', categoryIndex: 3, unitPrice: 1090, unitType: 'un' as const, quantity: '35', minimumQuantity: '10', maximumQuantity: '80', outTotal: 0 },
    { name: 'Esponja Dupla Face', categoryIndex: 3, unitPrice: 299, unitType: 'un' as const, quantity: '100', minimumQuantity: '25', maximumQuantity: '200', outTotal: 82 },
    { name: 'Saco de Lixo 50L 30 Unidades', categoryIndex: 3, unitPrice: 1690, unitType: 'un' as const, quantity: '65', minimumQuantity: '15', maximumQuantity: '130', outTotal: 24 },
    { name: 'Pano de Chão', categoryIndex: 3, unitPrice: 799, unitType: 'un' as const, quantity: '55', minimumQuantity: '12', maximumQuantity: '110', outTotal: 15 },
    { name: 'Álcool 70% 1L', categoryIndex: 3, unitPrice: 999, unitType: 'un' as const, quantity: '45', minimumQuantity: '12', maximumQuantity: '100', outTotal: 37 },
    { name: 'Limpa Vidros 500ml', categoryIndex: 3, unitPrice: 899, unitType: 'un' as const, quantity: '50', minimumQuantity: '12', maximumQuantity: '100', outTotal: 17 },
    { name: 'Sabão em Barra 5 Unidades', categoryIndex: 3, unitPrice: 1190, unitType: 'un' as const, quantity: '72', minimumQuantity: '18', maximumQuantity: '140', outTotal: 26 },
];

// Each row contains the product index, quantity and days before the legacy seed run.
export const demoOutboundMoves: [number, number, number][] = [
    [0, 3, 28], [0, 4, 19], [0, 5, 8], [0, 3, 2], // Arroz 5kg
    [1, 8, 25], [1, 8, 13], [1, 8, 4], [1, 2, 1], // Feijão 1kg
    [2, 11, 19], [2, 11, 3], // Macarrão 500g
    [3, 14, 18], [3, 15, 4], // Café Torrado 500g
    [4, 15, 17], [4, 15, 5], // Açúcar Cristal 1kg
    [5, 9, 16], [5, 9, 6], // Óleo de Soja 900ml
    [7, 6, 21], [7, 6, 1], // Sal Refinado 1kg
    [8, 15, 20], [8, 16, 2], // Leite Condensado 395g
    [9, 20, 19], [9, 20, 3], // Molho de Tomate 300g
    [10, 17, 18], [10, 18, 4], // Biscoito Recheado 140g
    [11, 17, 17], [11, 18, 5], // Achocolatado 400g
    [12, 5, 16], [12, 5, 6], // Aveia em Flocos 500g
    [13, 8, 28], [13, 10, 16], [13, 12, 6], // Água Mineral 500ml
    [14, 10, 25], [14, 10, 16], [14, 10, 6], [14, 9, 1], // Refrigerante 2L
    [15, 10, 20], [15, 10, 2], // Suco de Uva 1L
    [16, 12, 19], [16, 13, 3], // Suco de Laranja 1L
    [17, 32, 18], [17, 33, 4], // Leite Integral 1L
    [18, 9, 17], [18, 9, 5], // Leite Desnatado 1L
    [20, 25, 15], [20, 25, 7], // Refrigerante Lata 350ml
    [21, 17, 21], [21, 17, 1], // Energético 250ml
    [22, 8, 20], [22, 8, 2], // Chá Gelado 1,5L
    [23, 6, 19], [23, 6, 3], // Água de Coco 1L
    [24, 21, 18], [24, 21, 4], // Bebida Isotônica 500ml
    [25, 17, 17], [25, 18, 5], // Bebida Láctea Chocolate 200ml
    [26, 7, 22], [26, 8, 10], [26, 5, 4], // Sabonete em Barra
    [28, 12, 21], [28, 13, 1], // Creme Dental 90g
    [29, 9, 20], [29, 9, 2], // Escova Dental Macia
    [30, 19, 19], [30, 20, 3], // Desodorante Aerosol 150ml
    [32, 10, 17], [32, 10, 5], // Papel Higiênico 12 Rolos
    [33, 7, 16], [33, 8, 6], // Fio Dental 50m
    [34, 11, 15], [34, 12, 7], // Protetor Solar FPS 50
    [35, 7, 21], [35, 7, 1], // Algodão Hidrófilo 100g
    [36, 15, 20], [36, 15, 2], // Lenço Umedecido 48 Unidades
    [37, 23, 19], [37, 24, 3], // Enxaguante Bucal 250ml
    [38, 6, 18], [38, 6, 4], // Hidratante Corporal 200ml
    [39, 13, 22], [39, 13, 10], [39, 13, 3], [39, 10, 1], // Detergente 500ml
    [41, 12, 15], [41, 13, 7], // Desinfetante 2L
    [42, 22, 21], [42, 23, 1], // Sabão em Pó 1kg
    [43, 10, 20], [43, 10, 2], // Amaciante 2L
    [44, 16, 19], [44, 16, 3], // Limpador Multiuso 500ml
    [46, 41, 17], [46, 41, 5], // Esponja Dupla Face
    [47, 12, 16], [47, 12, 6], // Saco de Lixo 50L
    [48, 7, 15], [48, 8, 7], // Pano de Chão
    [49, 18, 21], [49, 19, 1], // Álcool 70% 1L
    [50, 8, 20], [50, 9, 2], // Limpa Vidros 500ml
    [51, 13, 19], [51, 13, 3], // Sabão em Barra
];

export const demoDayMs = 24 * 60 * 60 * 1000;

const demoTimeZone = "America/Sao_Paulo";
const datePartsFormatter = new Intl.DateTimeFormat("en-US", {
    timeZone: demoTimeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
});

function getMoveDates(now: Date, products: { outTotal: number }[], outboundMoves: [number, number, number][]) {
    const { year, month, day } = Object.fromEntries(
        datePartsFormatter.formatToParts(now).map(({ type, value }) => [type, value]),
    );
    const today = Date.parse(`${year}-${month}-${day}T03:00:00Z`);
    const daysAgo = (age: number) => new Date(Math.min(today - age * demoDayMs, now.getTime()));

    // Cycle through the 30 days. Products with withdrawals need at least one previous day.
    const inboundAges = products.map(({ outTotal }, index) =>
        Math.max(outTotal > 0 ? 1 : 0, (index * 7 + 18) % 30),
    );
    return {
        inbound: inboundAges.map(daysAgo),
        outbound: outboundMoves.map(([index, , legacyAge]) =>
            // Scale the legacy 1–28 day range to the days strictly after the initial receipt.
            daysAgo(Math.round((legacyAge - 1) * (inboundAges[index] - 1) / 27)),
        ),
    };
}

export const seedCategories = [...demoCategories, "Eletrônicos"];

export const seedProducts = [
    { name: 'Granola de Castanhas 400 g', categoryIndex: 0, unitPrice: 1590, unitType: 'un' as const, quantity: '57', minimumQuantity: '12', maximumQuantity: '112', outTotal: 15 },
    { name: 'Grão-de-bico Seco 500 g', categoryIndex: 0, unitPrice: 839, unitType: 'un' as const, quantity: '26', minimumQuantity: '7', maximumQuantity: '65', outTotal: 26 },
    { name: 'Cuscuz Marroquino 500 g', categoryIndex: 0, unitPrice: 942, unitType: 'un' as const, quantity: '54', minimumQuantity: '14', maximumQuantity: '105', outTotal: 22 },
    { name: 'Geleia de Amora 240 g', categoryIndex: 0, unitPrice: 1399, unitType: 'un' as const, quantity: '40', minimumQuantity: '10', maximumQuantity: '74', outTotal: 29 },
    { name: 'Mandioca Chips 100 g', categoryIndex: 0, unitPrice: 657, unitType: 'un' as const, quantity: '72', minimumQuantity: '18', maximumQuantity: '145', outTotal: 30 },
    { name: 'Pasta de Amendoim Integral 450 g', categoryIndex: 0, unitPrice: 1845, unitType: 'un' as const, quantity: '51', minimumQuantity: '14', maximumQuantity: '104', outTotal: 18 },
    { name: 'Farofa de Banana 300 g', categoryIndex: 0, unitPrice: 789, unitType: 'un' as const, quantity: '36', minimumQuantity: '8', maximumQuantity: '82', outTotal: 0 },
    { name: 'Azeitona Verde Fatiada 180 g', categoryIndex: 0, unitPrice: 1095, unitType: 'un' as const, quantity: '62', minimumQuantity: '14', maximumQuantity: '125', outTotal: 12 },
    { name: 'Mel Silvestre 280 g', categoryIndex: 0, unitPrice: 1999, unitType: 'un' as const, quantity: '40', minimumQuantity: '11', maximumQuantity: '72', outTotal: 31 },
    { name: 'Milho para Pipoca 400 g', categoryIndex: 0, unitPrice: 496, unitType: 'un' as const, quantity: '79', minimumQuantity: '18', maximumQuantity: '140', outTotal: 40 },
    { name: 'Torrada Integral com Alecrim 120 g', categoryIndex: 0, unitPrice: 565, unitType: 'un' as const, quantity: '92', minimumQuantity: '22', maximumQuantity: '175', outTotal: 35 },
    { name: 'Ervilha Partida 500 g', categoryIndex: 0, unitPrice: 685, unitType: 'un' as const, quantity: '47', minimumQuantity: '14', maximumQuantity: '94', outTotal: 35 },
    { name: 'Quinoa Branca 250 g', categoryIndex: 0, unitPrice: 1492, unitType: 'un' as const, quantity: '32', minimumQuantity: '9', maximumQuantity: '66', outTotal: 10 },
    { name: 'Kombucha de Maracujá 355 mL', categoryIndex: 1, unitPrice: 879, unitType: 'un' as const, quantity: '88', minimumQuantity: '20', maximumQuantity: '162', outTotal: 30 },
    { name: 'Soda de Melancia 1 L', categoryIndex: 1, unitPrice: 582, unitType: 'un' as const, quantity: '53', minimumQuantity: '13', maximumQuantity: '96', outTotal: 39 },
    { name: 'Néctar de Pêssego 900 mL', categoryIndex: 1, unitPrice: 697, unitType: 'un' as const, quantity: '63', minimumQuantity: '17', maximumQuantity: '112', outTotal: 20 },
    { name: 'Suco de Maçã Integral 750 mL', categoryIndex: 1, unitPrice: 1148, unitType: 'un' as const, quantity: '53', minimumQuantity: '14', maximumQuantity: '102', outTotal: 25 },
    { name: 'Bebida de Aveia 1 L', categoryIndex: 1, unitPrice: 925, unitType: 'un' as const, quantity: '84', minimumQuantity: '18', maximumQuantity: '145', outTotal: 65 },
    { name: 'Bebida de Amêndoas sem Açúcar 1 L', categoryIndex: 1, unitPrice: 1228, unitType: 'un' as const, quantity: '49', minimumQuantity: '11', maximumQuantity: '87', outTotal: 18 },
    { name: 'Tônica de Capim-limão 269 mL', categoryIndex: 1, unitPrice: 526, unitType: 'un' as const, quantity: '68', minimumQuantity: '16', maximumQuantity: '125', outTotal: 0 },
    { name: 'Soda de Tangerina 350 mL', categoryIndex: 1, unitPrice: 398, unitType: 'un' as const, quantity: '114', minimumQuantity: '26', maximumQuantity: '211', outTotal: 50 },
    { name: 'Café Gelado com Baunilha 220 mL', categoryIndex: 1, unitPrice: 746, unitType: 'un' as const, quantity: '42', minimumQuantity: '9', maximumQuantity: '86', outTotal: 34 },
    { name: 'Mate com Limão 1 L', categoryIndex: 1, unitPrice: 594, unitType: 'un' as const, quantity: '47', minimumQuantity: '11', maximumQuantity: '92', outTotal: 16 },
    { name: 'Mosto de Uva com Gengibre 300 mL', categoryIndex: 1, unitPrice: 882, unitType: 'un' as const, quantity: '42', minimumQuantity: '9', maximumQuantity: '78', outTotal: 12 },
    { name: 'Água Aromatizada com Pepino 510 mL', categoryIndex: 1, unitPrice: 368, unitType: 'un' as const, quantity: '54', minimumQuantity: '11', maximumQuantity: '103', outTotal: 42 },
    { name: 'Bebida de Caju com Cacau 250 mL', categoryIndex: 1, unitPrice: 561, unitType: 'un' as const, quantity: '78', minimumQuantity: '21', maximumQuantity: '163', outTotal: 35 },
    { name: 'Espuma Facial de Calêndula 150 mL', categoryIndex: 2, unitPrice: 1835, unitType: 'un' as const, quantity: '72', minimumQuantity: '19', maximumQuantity: '140', outTotal: 20 },
    { name: 'Máscara Capilar de Murumuru 300 g', categoryIndex: 2, unitPrice: 2490, unitType: 'un' as const, quantity: '31', minimumQuantity: '9', maximumQuantity: '68', outTotal: 0 },
    { name: 'Creme de Mãos com Karité 60 g', categoryIndex: 2, unitPrice: 1345, unitType: 'un' as const, quantity: '58', minimumQuantity: '13', maximumQuantity: '116', outTotal: 25 },
    { name: 'Escova Massageadora Capilar', categoryIndex: 2, unitPrice: 876, unitType: 'un' as const, quantity: '49', minimumQuantity: '10', maximumQuantity: '103', outTotal: 18 },
    { name: 'Sérum Facial com Niacinamida 30 mL', categoryIndex: 2, unitPrice: 2795, unitType: 'un' as const, quantity: '48', minimumQuantity: '11', maximumQuantity: '94', outTotal: 39 },
    { name: 'Óleo Capilar de Semente de Uva 50 mL', categoryIndex: 2, unitPrice: 1949, unitType: 'un' as const, quantity: '29', minimumQuantity: '8', maximumQuantity: '65', outTotal: 0 },
    { name: 'Toalha Facial de Algodão 30 × 30 cm', categoryIndex: 2, unitPrice: 953, unitType: 'un' as const, quantity: '52', minimumQuantity: '14', maximumQuantity: '111', outTotal: 20 },
    { name: 'Esponja Facial de Celulose 2 Peças', categoryIndex: 2, unitPrice: 745, unitType: 'un' as const, quantity: '41', minimumQuantity: '9', maximumQuantity: '84', outTotal: 15 },
    { name: 'Bálsamo Labial Neutro FPS 30 4 g', categoryIndex: 2, unitPrice: 1236, unitType: 'un' as const, quantity: '27', minimumQuantity: '7', maximumQuantity: '54', outTotal: 23 },
    { name: 'Lixa Polidora de Unhas 4 Faces', categoryIndex: 2, unitPrice: 395, unitType: 'un' as const, quantity: '45', minimumQuantity: '11', maximumQuantity: '96', outTotal: 14 },
    { name: 'Discos Reutilizáveis de Bambu 8 Peças', categoryIndex: 2, unitPrice: 1698, unitType: 'un' as const, quantity: '67', minimumQuantity: '18', maximumQuantity: '135', outTotal: 30 },
    { name: 'Gel de Banho de Chá Branco 280 mL', categoryIndex: 2, unitPrice: 1442, unitType: 'un' as const, quantity: '59', minimumQuantity: '12', maximumQuantity: '106', outTotal: 47 },
    { name: 'Manteiga Corporal de Cupuaçu 180 g', categoryIndex: 2, unitPrice: 2384, unitType: 'un' as const, quantity: '43', minimumQuantity: '11', maximumQuantity: '84', outTotal: 12 },
    { name: 'Desengordurante Cítrico 450 mL', categoryIndex: 3, unitPrice: 894, unitType: 'un' as const, quantity: '59', minimumQuantity: '12', maximumQuantity: '108', outTotal: 49 },
    { name: 'Pastilha para Lavadora de Louça 15 Unidades', categoryIndex: 3, unitPrice: 1945, unitType: 'un' as const, quantity: '43', minimumQuantity: '12', maximumQuantity: '86', outTotal: 0 },
    { name: 'Neutralizador de Odores para Tecidos 250 mL', categoryIndex: 3, unitPrice: 1260, unitType: 'un' as const, quantity: '54', minimumQuantity: '13', maximumQuantity: '97', outTotal: 25 },
    { name: 'Alvejante sem Cloro para Roupas Coloridas 1 L', categoryIndex: 3, unitPrice: 1147, unitType: 'un' as const, quantity: '54', minimumQuantity: '11', maximumQuantity: '104', outTotal: 45 },
    { name: 'Tira-manchas de Oxigênio Ativo 400 g', categoryIndex: 3, unitPrice: 1628, unitType: 'un' as const, quantity: '53', minimumQuantity: '12', maximumQuantity: '109', outTotal: 20 },
    { name: 'Higienizador para Bancadas de Inox 400 mL', categoryIndex: 3, unitPrice: 1155, unitType: 'un' as const, quantity: '53', minimumQuantity: '14', maximumQuantity: '104', outTotal: 32 },
    { name: 'Escova para Rejunte de Cerdas Firmes', categoryIndex: 3, unitPrice: 743, unitType: 'un' as const, quantity: '39', minimumQuantity: '8', maximumQuantity: '80', outTotal: 0 },
    { name: 'Fibra Vegetal para Lavar Louça 3 Peças', categoryIndex: 3, unitPrice: 696, unitType: 'un' as const, quantity: '88', minimumQuantity: '8', maximumQuantity: '156', outTotal: 82 },
    { name: 'Saco Compostável de 30 L com 12 Unidades', categoryIndex: 3, unitPrice: 1579, unitType: 'un' as const, quantity: '49', minimumQuantity: '10', maximumQuantity: '96', outTotal: 24 },
    { name: 'Flanela de Microfibra 35 × 35 cm', categoryIndex: 3, unitPrice: 724, unitType: 'un' as const, quantity: '36', minimumQuantity: '9', maximumQuantity: '77', outTotal: 15 },
    { name: 'Gel Sanitário de Eucalipto 600 mL', categoryIndex: 3, unitPrice: 988, unitType: 'un' as const, quantity: '37', minimumQuantity: '10', maximumQuantity: '86', outTotal: 37 },
    { name: 'Rodo de Pia com Base de Silicone', categoryIndex: 3, unitPrice: 1374, unitType: 'un' as const, quantity: '46', minimumQuantity: '9', maximumQuantity: '92', outTotal: 17 },
    { name: 'Escova Lava-garrafas de Bambu', categoryIndex: 3, unitPrice: 1094, unitType: 'un' as const, quantity: '65', minimumQuantity: '16', maximumQuantity: '132', outTotal: 26 },
    { name: 'Mouse Óptico Sem Fio 2,4 GHz 1600 DPI', categoryIndex: 4, unitPrice: 4520, unitType: 'un' as const, quantity: '43', minimumQuantity: '9', maximumQuantity: '85', outTotal: 13 },
    { name: 'Teclado USB ABNT2 de Perfil Baixo', categoryIndex: 4, unitPrice: 6250, unitType: 'un' as const, quantity: '24', minimumQuantity: '6', maximumQuantity: '54', outTotal: 0 },
    { name: 'Cabo USB-C Trançado 60 W 2 m', categoryIndex: 4, unitPrice: 1980, unitType: 'un' as const, quantity: '72', minimumQuantity: '16', maximumQuantity: '144', outTotal: 31 },
    { name: 'Carregador Portátil USB-C 10.000 mAh', categoryIndex: 4, unitPrice: 9950, unitType: 'un' as const, quantity: '24', minimumQuantity: '5', maximumQuantity: '44', outTotal: 19 },
    { name: 'Adaptador USB-C para HDMI 4K 60 Hz', categoryIndex: 4, unitPrice: 6750, unitType: 'un' as const, quantity: '23', minimumQuantity: '6', maximumQuantity: '50', outTotal: 17 },
    { name: 'Fone Bluetooth 5.3 com Estojo de Recarga', categoryIndex: 4, unitPrice: 11290, unitType: 'un' as const, quantity: '32', minimumQuantity: '7', maximumQuantity: '64', outTotal: 25 },
    { name: 'Hub USB 3.0 de 4 Portas', categoryIndex: 4, unitPrice: 5290, unitType: 'un' as const, quantity: '31', minimumQuantity: '8', maximumQuantity: '60', outTotal: 0 },
    { name: 'Carregador de Tomada USB-C PD 30 W', categoryIndex: 4, unitPrice: 5730, unitType: 'un' as const, quantity: '41', minimumQuantity: '8', maximumQuantity: '79', outTotal: 22 },
];

export const seedOutboundMoves: [number, number, number][] = [
    ...demoOutboundMoves,
    [52, 6, 17], [52, 7, 3],
    [54, 15, 23], [54, 16, 5],
    [55, 9, 14], [55, 10, 2],
    [56, 8, 16], [56, 9, 1],
    [57, 12, 21], [57, 13, 4],
    [59, 10, 19], [59, 12, 6],
];

export function getDemoMoveDates(now: Date) {
    return getMoveDates(now, demoProducts, demoOutboundMoves);
}

export function getSeedMoveDates(now: Date) {
    return getMoveDates(now, seedProducts, seedOutboundMoves);
}
