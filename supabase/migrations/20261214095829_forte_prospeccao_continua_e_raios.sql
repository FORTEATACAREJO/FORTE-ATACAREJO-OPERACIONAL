-- Distância em linha reta entre sedes municipais, em km.
-- Coordenadas: https://github.com/kelvins/municipios-brasileiros/blob/main/csv/municipios.csv
-- Se houver sobreposição, usa o polo elegível mais próximo.
create table public.fc_prospeccao_areas (
 uf text not null,
 municipio text not null,
 polo text not null,
 distancia_km numeric(7,2) not null,
 no_raio boolean not null,
 primary key (uf, municipio)
);
alter table public.fc_prospeccao_areas enable row level security;
revoke all on public.fc_prospeccao_areas from public, anon, authenticated;
grant select on public.fc_prospeccao_areas to authenticated;
create policy prospeccao_areas_leitura on public.fc_prospeccao_areas for select to authenticated using (true);

insert into public.fc_prospeccao_areas values
 ('MT','ACORIZAL','Cuiabá',53.48,true),
 ('MT','AGUA BOA','Rondonópolis',377.87,false),
 ('MT','ALTA FLORESTA','Cuiabá',637.62,false),
 ('MT','ALTO ARAGUAIA','Rondonópolis',178.01,false),
 ('MT','ALTO BOA VISTA','Rondonópolis',637.87,false),
 ('MT','ALTO GARCAS','Rondonópolis',129.66,true),
 ('MT','ALTO PARAGUAI','Cuiabá',127.61,true),
 ('MT','ALTO TAQUARI','Rondonópolis',208.76,false),
 ('MT','APIACAS','Cuiabá',689.96,false),
 ('MT','ARAGUAIANA','Rondonópolis',310.51,false),
 ('MT','ARAGUAINHA','Rondonópolis',176.42,false),
 ('MT','ARAPUTANGA','Cuiabá',241.01,false),
 ('MT','ARENAPOLIS','Cuiabá',151.27,false),
 ('MT','ARIPUANA','Cuiabá',704.89,false),
 ('MT','BARAO DE MELGACO','Cuiabá',68.88,true),
 ('MT','BARRA DO BUGRES','Cuiabá',130.98,true),
 ('MT','BARRA DO GARCAS','Rondonópolis',261.71,false),
 ('MT','BOA ESPERANCA DO NORTE','Cuiabá',254.28,false),
 ('MT','BOM JESUS DO ARAGUAIA','Rondonópolis',584.99,false),
 ('MT','BRASNORTE','Cuiabá',434.63,false),
 ('MT','CACERES','Cuiabá',177.54,false),
 ('MT','CAMPINAPOLIS','Rondonópolis',286.35,false),
 ('MT','CAMPO NOVO DO PARECIS','Cuiabá',289.60,false),
 ('MT','CAMPO VERDE','Cuiabá',100.32,true),
 ('MT','CAMPOS DE JULIO','Cuiabá',401.47,false),
 ('MT','CANABRAVA DO NORTE','Rondonópolis',674.20,false),
 ('MT','CANARANA','Rondonópolis',411.96,false),
 ('MT','CARLINDA','Cuiabá',629.07,false),
 ('MT','CASTANHEIRA','Cuiabá',566.95,false),
 ('MT','CHAPADA DOS GUIMARAES','Cuiabá',40.21,true),
 ('MT','CLAUDIA','Cuiabá',473.70,false),
 ('MT','COCALINHO','Rondonópolis',453.10,false),
 ('MT','COLIDER','Cuiabá',536.78,false),
 ('MT','COLNIZA','Cuiabá',762.39,false),
 ('MT','COMODORO','Cuiabá',451.53,false),
 ('MT','CONFRESA','Rondonópolis',727.43,false),
 ('MT','CONQUISTA D OESTE','Cuiabá',388.51,false),
 ('MT','COTRIGUACU','Cuiabá',686.56,false),
 ('MT','CUIABA','Cuiabá',0.00,true),
 ('MT','CURVELANDIA','Cuiabá',194.48,false),
 ('MT','DENISE','Cuiabá',141.29,true),
 ('MT','DIAMANTINO','Cuiabá',138.03,true),
 ('MT','DOM AQUINO','Rondonópolis',79.19,true),
 ('MT','FELIZ NATAL','Cuiabá',379.39,false),
 ('MT','FIGUEIROPOLIS D OESTE','Cuiabá',283.57,false),
 ('MT','GAUCHA DO NORTE','Rondonópolis',395.48,false),
 ('MT','GENERAL CARNEIRO','Rondonópolis',217.80,false),
 ('MT','GLORIA D OESTE','Cuiabá',237.68,false),
 ('MT','GUARANTA DO NORTE','Cuiabá',640.03,false),
 ('MT','GUIRATINGA','Rondonópolis',94.80,true),
 ('MT','INDIAVAI','Cuiabá',266.25,false),
 ('MT','IPIRANGA DO NORTE','Cuiabá',373.69,false),
 ('MT','ITANHANGA','Cuiabá',379.94,false),
 ('MT','ITAUBA','Cuiabá',512.53,false),
 ('MT','ITIQUIRA','Rondonópolis',98.40,true),
 ('MT','JACIARA','Rondonópolis',67.35,true),
 ('MT','JANGADA','Cuiabá',58.67,true),
 ('MT','JAURU','Cuiabá',298.85,false),
 ('MT','JUARA','Cuiabá',506.34,false),
 ('MT','JUINA','Cuiabá',550.60,false),
 ('MT','JURUENA','Cuiabá',636.50,false),
 ('MT','JUSCIMEIRA','Rondonópolis',52.18,true),
 ('MT','LAMBARI D OESTE','Cuiabá',206.79,false),
 ('MT','LUCAS DO RIO VERDE','Cuiabá',283.44,false),
 ('MT','LUCIARA','Rondonópolis',723.68,false),
 ('MT','MARCELANDIA','Cuiabá',537.34,false),
 ('MT','MATUPA','Cuiabá',615.32,false),
 ('MT','MIRASSOL D OESTE','Cuiabá',214.07,false),
 ('MT','NOBRES','Cuiabá',101.14,true),
 ('MT','NORTELANDIA','Cuiabá',147.89,true),
 ('MT','NOSSA SENHORA DO LIVRAMENTO','Cuiabá',32.46,true),
 ('MT','NOVA BANDEIRANTES','Cuiabá',666.03,false),
 ('MT','NOVA BRASILANDIA','Cuiabá',140.44,true),
 ('MT','NOVA CANAA DO NORTE','Cuiabá',560.97,false),
 ('MT','NOVA GUARITA','Cuiabá',592.86,false),
 ('MT','NOVA LACERDA','Cuiabá',396.51,false),
 ('MT','NOVA MARILANDIA','Cuiabá',167.09,false),
 ('MT','NOVA MARINGA','Cuiabá',306.97,false),
 ('MT','NOVA MONTE VERDE','Cuiabá',641.77,false),
 ('MT','NOVA MUTUM','Cuiabá',196.12,false),
 ('MT','NOVA NAZARE','Rondonópolis',413.62,false),
 ('MT','NOVA OLIMPIA','Cuiabá',156.50,false),
 ('MT','NOVA SANTA HELENA','Cuiabá',535.74,false),
 ('MT','NOVA UBIRATA','Cuiabá',304.87,false),
 ('MT','NOVA XAVANTINA','Rondonópolis',315.64,false),
 ('MT','NOVO HORIZONTE DO NORTE','Cuiabá',485.37,false),
 ('MT','NOVO MUNDO','Cuiabá',635.12,false),
 ('MT','NOVO SANTO ANTONIO','Rondonópolis',609.98,false),
 ('MT','NOVO SAO JOAQUIM','Rondonópolis',245.27,false),
 ('MT','PARANAITA','Cuiabá',662.08,false),
 ('MT','PARANATINGA','Rondonópolis',235.42,false),
 ('MT','PEDRA PRETA','Rondonópolis',24.80,true),
 ('MT','PEIXOTO DE AZEVEDO','Cuiabá',609.80,false),
 ('MT','PLANALTO DA SERRA','Cuiabá',176.29,false),
 ('MT','POCONE','Cuiabá',93.08,true),
 ('MT','PONTAL DO ARAGUAIA','Rondonópolis',253.85,false),
 ('MT','PONTE BRANCA','Rondonópolis',194.54,false),
 ('MT','PONTES E LACERDA','Cuiabá',350.51,false),
 ('MT','PORTO ALEGRE DO NORTE','Rondonópolis',701.14,false),
 ('MT','PORTO DOS GAUCHOS','Cuiabá',474.16,false),
 ('MT','PORTO ESPERIDIAO','Cuiabá',254.67,false),
 ('MT','PORTO ESTRELA','Cuiabá',124.24,true),
 ('MT','POXOREU','Rondonópolis',74.55,true),
 ('MT','PRIMAVERA DO LESTE','Rondonópolis',109.49,true),
 ('MT','QUERENCIA','Rondonópolis',503.82,false),
 ('MT','RESERVA DO CABACAL','Cuiabá',259.87,false),
 ('MT','RIBEIRAO CASCALHEIRA','Rondonópolis',495.59,false),
 ('MT','RIBEIRAOZINHO','Rondonópolis',207.38,false),
 ('MT','RIO BRANCO','Cuiabá',220.94,false),
 ('MT','RONDOLANDIA','Cuiabá',786.45,false),
 ('MT','RONDONOPOLIS','Rondonópolis',0.00,true),
 ('MT','ROSARIO OESTE','Cuiabá',93.02,true),
 ('MT','SALTO DO CEU','Cuiabá',224.31,false),
 ('MT','SANTA CARMEM','Cuiabá',420.79,false),
 ('MT','SANTA CRUZ DO XINGU','Cuiabá',726.54,false),
 ('MT','SANTA RITA DO TRIVELATO','Cuiabá',217.63,false),
 ('MT','SANTA TEREZINHA','Rondonópolis',802.02,false),
 ('MT','SANTO AFONSO','Cuiabá',157.23,false),
 ('MT','SANTO ANTONIO DO LESTE','Rondonópolis',215.23,false),
 ('MT','SANTO ANTONIO DO LEVERGER','Cuiabá',29.22,true),
 ('MT','SAO FELIX DO ARAGUAIA','Rondonópolis',688.53,false),
 ('MT','SAO JOSE DO POVO','Rondonópolis',41.45,true),
 ('MT','SAO JOSE DO RIO CLARO','Cuiabá',249.54,false),
 ('MT','SAO JOSE DO XINGU','Cuiabá',645.40,false),
 ('MT','SAO JOSE DOS QUATRO MARCOS','Cuiabá',222.75,false),
 ('MT','SAO PEDRO DA CIPA','Rondonópolis',58.92,true),
 ('MT','SAPEZAL','Cuiabá',408.55,false),
 ('MT','SERRA NOVA DOURADA','Rondonópolis',598.65,false),
 ('MT','SINOP','Cuiabá',420.76,false),
 ('MT','SORRISO','Cuiabá',342.50,false),
 ('MT','TABAPORA','Cuiabá',484.71,false),
 ('MT','TANGARA DA SERRA','Cuiabá',185.16,false),
 ('MT','TAPURAH','Cuiabá',326.30,false),
 ('MT','TERRA NOVA DO NORTE','Cuiabá',573.05,false),
 ('MT','TESOURO','Rondonópolis',122.84,true),
 ('MT','TORIXOREU','Rondonópolis',223.93,false),
 ('MT','UNIAO DO SUL','Cuiabá',489.92,false),
 ('MT','VALE DE SAO DOMINGOS','Cuiabá',320.34,false),
 ('MT','VARZEA GRANDE','Cuiabá',6.22,true),
 ('MT','VERA','Cuiabá',376.71,false),
 ('MT','VILA BELA DA SANTISSIMA TRINDADE','Cuiabá',418.48,false),
 ('MT','VILA RICA','Rondonópolis',812.30,false),
 ('GO','ABADIA DE GOIAS','Edealina',77.83,false),
 ('GO','ABADIANIA','Cristalina',132.66,false),
 ('GO','ACREUNA','Edealina',75.45,false),
 ('GO','ADELANDIA','Edealina',124.45,false),
 ('GO','AGUA FRIA DE GOIAS','Cristalina',199.84,false),
 ('GO','AGUA LIMPA','Caldas Novas',39.71,true),
 ('GO','AGUAS LINDAS DE GOIAS','Cristalina',132.67,false),
 ('GO','ALEXANIA','Cristalina',122.02,false),
 ('GO','ALOANDIA','Caldas Novas',90.28,true),
 ('GO','ALTO HORIZONTE','Porangatu',86.76,true),
 ('GO','ALTO PARAISO DE GOIAS','Porangatu',193.10,false),
 ('GO','ALVORADA DO NORTE','Cristalina',281.35,false),
 ('GO','AMARALINA','Porangatu',56.13,true),
 ('GO','AMERICANO DO BRASIL','Edealina',134.72,false),
 ('GO','AMORINOPOLIS','Edealina',176.42,false),
 ('GO','ANAPOLIS','Edealina',143.45,false),
 ('GO','ANHANGUERA','Caldas Novas',78.28,true),
 ('GO','ANICUNS','Edealina',111.30,false),
 ('GO','APARECIDA DE GOIANIA','Edealina',80.50,false),
 ('GO','APARECIDA DO RIO DOCE','Edealina',184.76,false),
 ('GO','APORE','Itumbiara',291.69,false),
 ('GO','ARACU','Edealina',118.72,false),
 ('GO','ARAGARCAS','Edealina',322.48,false),
 ('GO','ARAGOIANIA','Edealina',61.74,false),
 ('GO','ARAGUAPAZ','Porangatu',243.34,false),
 ('GO','ARENOPOLIS','Edealina',232.14,false),
 ('GO','ARUANA','Porangatu',264.66,false),
 ('GO','AURILANDIA','Edealina',118.82,false),
 ('GO','AVELINOPOLIS','Edealina',106.84,false),
 ('GO','BALIZA','Edealina',335.06,false),
 ('GO','BARRO ALTO','Porangatu',171.75,false),
 ('GO','BELA VISTA DE GOIAS','Caldas Novas',92.87,true),
 ('GO','BOM JARDIM DE GOIAS','Edealina',299.35,false),
 ('GO','BOM JESUS DE GOIAS','Itumbiara',59.31,false),
 ('GO','BONFINOPOLIS','Edealina',116.74,false),
 ('GO','BONOPOLIS','Porangatu',74.56,true),
 ('GO','BRAZABRANTES','Edealina',114.61,false),
 ('GO','BRITANIA','Edealina',290.33,false),
 ('GO','BURITI ALEGRE','Caldas Novas',62.06,true),
 ('GO','BURITI DE GOIAS','Edealina',160.63,false),
 ('GO','BURITINOPOLIS','Cristalina',285.53,false),
 ('GO','CABECEIRAS','Cristalina',130.22,false),
 ('GO','CACHOEIRA ALTA','Itumbiara',186.23,false),
 ('GO','CACHOEIRA DE GOIAS','Edealina',134.31,false),
 ('GO','CACHOEIRA DOURADA','Itumbiara',28.80,true),
 ('GO','CACU','Edealina',200.14,false),
 ('GO','CAIAPONIA','Edealina',233.74,false),
 ('GO','CALDAS NOVAS','Caldas Novas',0.00,true),
 ('GO','CALDAZINHA','Edealina',106.02,false),
 ('GO','CAMPESTRE DE GOIAS','Edealina',73.63,false),
 ('GO','CAMPINACU','Porangatu',73.65,true),
 ('GO','CAMPINORTE','Porangatu',97.25,true),
 ('GO','CAMPO ALEGRE DE GOIAS','Caldas Novas',90.61,true),
 ('GO','CAMPO LIMPO DE GOIAS','Edealina',139.43,false),
 ('GO','CAMPOS BELOS','Porangatu',261.74,false),
 ('GO','CAMPOS VERDES','Porangatu',104.68,true),
 ('GO','CARMO DO RIO VERDE','Porangatu',221.33,false),
 ('GO','CASTELANDIA','Edealina',93.67,false),
 ('GO','CATALAO','Catalão',0.00,true),
 ('GO','CATURAI','Edealina',110.39,false),
 ('GO','CAVALCANTE','Porangatu',187.33,false),
 ('GO','CERES','Porangatu',213.18,false),
 ('GO','CEZARINA','Edealina',51.65,false),
 ('GO','CHAPADAO DO CEU','Edealina',324.19,false),
 ('GO','CIDADE OCIDENTAL','Cristalina',83.75,false),
 ('GO','COCALZINHO DE GOIAS','Cristalina',164.79,false),
 ('GO','COLINAS DO SUL','Porangatu',140.56,true),
 ('GO','CORREGO DO OURO','Edealina',157.27,false),
 ('GO','CORUMBA DE GOIAS','Cristalina',158.57,false),
 ('GO','CORUMBAIBA','Caldas Novas',44.67,true),
 ('GO','CRISTALINA','Cristalina',0.00,true),
 ('GO','CRISTIANOPOLIS','Caldas Novas',61.22,true),
 ('GO','CRIXAS','Porangatu',151.38,false),
 ('GO','CROMINIA','Caldas Novas',94.77,true),
 ('GO','CUMARI','Catalão',24.48,true),
 ('GO','DAMIANOPOLIS','Cristalina',289.55,false),
 ('GO','DAMOLANDIA','Edealina',133.94,false),
 ('GO','DAVINOPOLIS','Catalão',40.95,false),
 ('GO','DIORAMA','Edealina',214.88,false),
 ('GO','DIVINOPOLIS DE GOIAS','Porangatu',298.04,false),
 ('GO','DOVERLANDIA','Edealina',292.85,false),
 ('GO','EDEALINA','Edealina',0.00,true),
 ('GO','EDEIA','Edealina',29.62,true),
 ('GO','ESTRELA DO NORTE','Porangatu',48.28,true),
 ('GO','FAINA','Edealina',232.04,false),
 ('GO','FAZENDA NOVA','Edealina',181.88,false),
 ('GO','FIRMINOPOLIS','Edealina',116.09,false),
 ('GO','FLORES DE GOIAS','Porangatu',253.56,false),
 ('GO','FORMOSA','Cristalina',139.65,false),
 ('GO','FORMOSO','Porangatu',37.67,true),
 ('GO','GAMELEIRA DE GOIAS','Cristalina',114.38,false),
 ('GO','GOIANAPOLIS','Edealina',122.39,false),
 ('GO','GOIANDIRA','Catalão',15.53,true),
 ('GO','GOIANESIA','Porangatu',208.27,false),
 ('GO','GOIANIA','Edealina',92.38,false),
 ('GO','GOIANIRA','Edealina',106.36,false),
 ('GO','GOIAS','Edealina',173.32,false),
 ('GO','GOIATUBA','Caldas Novas',83.85,true),
 ('GO','GOUVELANDIA','Itumbiara',94.24,false),
 ('GO','GUAPO','Edealina',67.50,false),
 ('GO','GUARAITA','Edealina',205.13,false),
 ('GO','GUARANI DE GOIAS','Porangatu',293.14,false),
 ('GO','GUARINOS','Porangatu',155.25,false),
 ('GO','HEITORAI','Edealina',190.36,false),
 ('GO','HIDROLANDIA','Edealina',69.24,false),
 ('GO','HIDROLINA','Porangatu',147.04,true),
 ('GO','IACIARA','Porangatu',281.60,false),
 ('GO','INACIOLANDIA','Itumbiara',81.99,false),
 ('GO','INDIARA','Edealina',46.62,false),
 ('GO','INHUMAS','Edealina',119.46,false),
 ('GO','IPAMERI','Caldas Novas',49.47,true),
 ('GO','IPIRANGA DE GOIAS','Porangatu',200.31,false),
 ('GO','IPORA','Edealina',189.43,false),
 ('GO','ISRAELANDIA','Edealina',180.97,false),
 ('GO','ITABERAI','Edealina',156.77,false),
 ('GO','ITAGUARI','Edealina',167.56,false),
 ('GO','ITAGUARU','Edealina',185.43,false),
 ('GO','ITAJA','Itumbiara',256.40,false),
 ('GO','ITAPACI','Porangatu',173.71,false),
 ('GO','ITAPIRAPUA','Edealina',204.75,false),
 ('GO','ITAPURANGA','Edealina',209.40,false),
 ('GO','ITARUMA','Itumbiara',228.22,false),
 ('GO','ITAUCU','Edealina',135.89,false),
 ('GO','ITUMBIARA','Itumbiara',0.00,true),
 ('GO','IVOLANDIA','Edealina',150.93,false),
 ('GO','JANDAIA','Edealina',65.99,false),
 ('GO','JARAGUA','Edealina',189.11,false),
 ('GO','JATAI','Edealina',223.64,false),
 ('GO','JAUPACI','Edealina',194.85,false),
 ('GO','JESUPOLIS','Edealina',166.96,false),
 ('GO','JOVIANIA','Edealina',42.31,false),
 ('GO','JUSSARA','Edealina',215.45,false),
 ('GO','LAGOA SANTA','Itumbiara',245.47,false),
 ('GO','LEOPOLDO DE BULHOES','Cristalina',121.45,false),
 ('GO','LUZIANIA','Cristalina',67.56,false),
 ('GO','MAIRIPOTABA','Edealina',23.26,true),
 ('GO','MAMBAI','Cristalina',300.42,false),
 ('GO','MARA ROSA','Porangatu',64.08,true),
 ('GO','MARZAGAO','Caldas Novas',26.62,true),
 ('GO','MATRINCHA','Edealina',249.49,false),
 ('GO','MAURILANDIA','Edealina',93.90,false),
 ('GO','MIMOSO DE GOIAS','Cristalina',199.62,false),
 ('GO','MINACU','Porangatu',101.04,true),
 ('GO','MINEIROS','Edealina',306.82,false),
 ('GO','MOIPORA','Edealina',150.48,false),
 ('GO','MONTE ALEGRE DE GOIAS','Porangatu',245.10,false),
 ('GO','MONTES CLAROS DE GOIAS','Edealina',242.78,false),
 ('GO','MONTIVIDIU','Edealina',160.04,false),
 ('GO','MONTIVIDIU DO NORTE','Porangatu',51.30,true),
 ('GO','MORRINHOS','Caldas Novas',50.99,true),
 ('GO','MORRO AGUDO DE GOIAS','Porangatu',230.58,false),
 ('GO','MOSSAMEDES','Edealina',155.92,false),
 ('GO','MOZARLANDIA','Porangatu',211.17,false),
 ('GO','MUNDO NOVO','Porangatu',127.75,true),
 ('GO','MUTUNOPOLIS','Porangatu',35.05,true),
 ('GO','NAZARIO','Edealina',96.55,false),
 ('GO','NEROPOLIS','Edealina',122.69,false),
 ('GO','NIQUELANDIA','Porangatu',136.36,true),
 ('GO','NOVA AMERICA','Porangatu',193.32,false),
 ('GO','NOVA AURORA','Caldas Novas',52.53,true),
 ('GO','NOVA CRIXAS','Porangatu',146.84,true),
 ('GO','NOVA GLORIA','Porangatu',195.10,false),
 ('GO','NOVA IGUACU DE GOIAS','Porangatu',97.67,true),
 ('GO','NOVA ROMA','Porangatu',248.34,false),
 ('GO','NOVA VENEZA','Edealina',122.94,false),
 ('GO','NOVO BRASIL','Edealina',190.80,false),
 ('GO','NOVO GAMA','Cristalina',91.08,false),
 ('GO','NOVO PLANALTO','Porangatu',44.27,true),
 ('GO','ORIZONA','Caldas Novas',86.36,true),
 ('GO','OURO VERDE DE GOIAS','Edealina',143.11,false),
 ('GO','OUVIDOR','Catalão',13.38,true),
 ('GO','PADRE BERNARDO','Cristalina',192.53,false),
 ('GO','PALESTINA DE GOIAS','Edealina',212.50,false),
 ('GO','PALMEIRAS DE GOIAS','Edealina',74.20,false),
 ('GO','PALMELO','Caldas Novas',51.06,true),
 ('GO','PALMINOPOLIS','Edealina',88.11,false),
 ('GO','PANAMA','Itumbiara',29.59,true),
 ('GO','PARANAIGUARA','Itumbiara',161.57,false),
 ('GO','PARAUNA','Edealina',98.78,false),
 ('GO','PEROLANDIA','Edealina',254.87,false),
 ('GO','PETROLINA DE GOIAS','Edealina',151.64,false),
 ('GO','PILAR DE GOIAS','Porangatu',154.05,false),
 ('GO','PIRACANJUBA','Caldas Novas',64.40,true),
 ('GO','PIRANHAS','Edealina',255.09,false),
 ('GO','PIRENOPOLIS','Cristalina',176.09,false),
 ('GO','PIRES DO RIO','Caldas Novas',61.46,true),
 ('GO','PLANALTINA','Cristalina',146.29,false),
 ('GO','PONTALINA','Edealina',25.35,true),
 ('GO','PORANGATU','Porangatu',0.00,true),
 ('GO','PORTEIRAO','Edealina',68.57,false),
 ('GO','PORTELANDIA','Edealina',320.07,false),
 ('GO','POSSE','Porangatu',308.73,false),
 ('GO','PROFESSOR JAMIL','Caldas Novas',85.66,true),
 ('GO','QUIRINOPOLIS','Itumbiara',130.76,false),
 ('GO','RIALMA','Porangatu',213.64,false),
 ('GO','RIANAPOLIS','Edealina',220.58,false),
 ('GO','RIO QUENTE','Caldas Novas',16.01,true),
 ('GO','RIO VERDE','Edealina',139.16,false),
 ('GO','RUBIATABA','Porangatu',204.11,false),
 ('GO','SANCLERLANDIA','Edealina',152.87,false),
 ('GO','SANTA BARBARA DE GOIAS','Edealina',94.85,false),
 ('GO','SANTA CRUZ DE GOIAS','Caldas Novas',50.03,true),
 ('GO','SANTA FE DE GOIAS','Edealina',239.77,false),
 ('GO','SANTA HELENA DE GOIAS','Edealina',107.89,false),
 ('GO','SANTA ISABEL','Porangatu',208.58,false),
 ('GO','SANTA RITA DO ARAGUAIA','Edealina',375.48,false),
 ('GO','SANTA RITA DO NOVO DESTINO','Porangatu',188.61,false),
 ('GO','SANTA ROSA DE GOIAS','Edealina',150.07,false),
 ('GO','SANTA TEREZA DE GOIAS','Porangatu',33.89,true),
 ('GO','SANTA TEREZINHA DE GOIAS','Porangatu',125.86,true),
 ('GO','SANTO ANTONIO DA BARRA','Edealina',103.97,false),
 ('GO','SANTO ANTONIO DE GOIAS','Edealina',111.38,false),
 ('GO','SANTO ANTONIO DO DESCOBERTO','Cristalina',114.78,false),
 ('GO','SAO DOMINGOS','Porangatu',261.20,false),
 ('GO','SAO FRANCISCO DE GOIAS','Edealina',172.07,false),
 ('GO','SAO JOAO D ALIANCA','Porangatu',224.99,false),
 ('GO','SAO JOAO DA PARAUNA','Edealina',104.33,false),
 ('GO','SAO LUIS DE MONTES BELOS','Edealina',125.50,false),
 ('GO','SAO LUIZ DO NORTE','Porangatu',159.25,false),
 ('GO','SAO MIGUEL DO ARAGUAIA','Porangatu',111.15,true),
 ('GO','SAO MIGUEL DO PASSA QUATRO','Caldas Novas',76.37,true),
 ('GO','SAO PATRICIO','Porangatu',224.32,false),
 ('GO','SAO SIMAO','Itumbiara',154.64,false),
 ('GO','SENADOR CANEDO','Edealina',100.20,false),
 ('GO','SERRANOPOLIS','Edealina',261.89,false),
 ('GO','SILVANIA','Cristalina',106.66,false),
 ('GO','SIMOLANDIA','Cristalina',283.18,false),
 ('GO','SITIO D ABADIA','Cristalina',262.98,false),
 ('GO','TAQUARAL DE GOIAS','Edealina',152.67,false),
 ('GO','TERESINA DE GOIAS','Porangatu',207.15,false),
 ('GO','TEREZOPOLIS DE GOIAS','Edealina',130.27,false),
 ('GO','TRES RANCHOS','Catalão',27.44,true),
 ('GO','TRINDADE','Edealina',87.78,false),
 ('GO','TROMBAS','Porangatu',44.84,true),
 ('GO','TURVANIA','Edealina',103.27,false),
 ('GO','TURVELANDIA','Edealina',82.57,false),
 ('GO','UIRAPURU','Porangatu',125.39,true),
 ('GO','URUACU','Porangatu',120.62,true),
 ('GO','URUANA','Edealina',214.02,false),
 ('GO','URUTAI','Caldas Novas',54.53,true),
 ('GO','VALPARAISO DE GOIAS','Cristalina',87.16,false),
 ('GO','VARJAO','Edealina',42.05,false),
 ('GO','VIANOPOLIS','Cristalina',96.17,false),
 ('GO','VICENTINOPOLIS','Edealina',37.37,false),
 ('GO','VILA BOA','Cristalina',201.39,false),
 ('GO','VILA PROPICIO','Cristalina',199.25,false);

alter table public.fc_prospeccao_triagem
 add column regiao_polo text,
 add column distancia_km numeric(7,2);
CREATE OR REPLACE FUNCTION public.fc_prospeccao_processar_lote(p_empresa uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
 v_progresso public.fc_prospeccao_progresso%rowtype;
 v_quantidade integer;
 v_ultimo uuid;
begin
 if p_empresa is null or not (
 (current_user='postgres' and auth.uid() is null) or
 (auth.uid() is not null and p_empresa=public.fc_current_empresa_id() and coalesce(public.fc_eh_admin(),false) and coalesce(public.fc_usuario_ativo(),false) and coalesce(private.access_app_allowed('vendas'),false))
 ) then raise exception 'Acesso comercial não autorizado.' using errcode='42501'; end if;
 if not pg_try_advisory_xact_lock(hashtextextended('forte-prospeccao:'||p_empresa::text,0)) then raise exception 'Outro lote em execução. Tente novamente.';end if;
 insert into public.fc_prospeccao_progresso(empresa_id) values(p_empresa) on conflict do nothing;
 select * into v_progresso from public.fc_prospeccao_progresso where empresa_id=p_empresa for update;
 with lote as materialized (
 select c.id,c.empresa_id,c.ativo,c.tipo_pessoa,c.documento,c.uf,
 regexp_replace(translate(upper(coalesce(c.cidade,'')),'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ','AAAAAEEEEIIIIOOOOOUUUUC'),'[^A-Z0-9]+',' ','g') cidade,
 regexp_replace(translate(upper(concat_ws(' ',c.razao_social,c.nome_fantasia)),'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ','AAAAAEEEEIIIIOOOOOUUUUC'),'[^A-Z0-9]+',' ','g') nome,
 nullif(btrim(c.site),'') is not null site, nullif(btrim(c.whatsapp),'') is not null whatsapp,nullif(btrim(c.email),'') is not null email
 from public.fc_clientes c
 where c.empresa_id=p_empresa
   and (v_progresso.varredura_terminada or v_progresso.ultimo_id is null or c.id>v_progresso.ultimo_id)
   and not exists (select 1 from public.fc_prospeccao_triagem t where t.empresa_id=p_empresa and t.cliente_id=c.id)
 order by c.id limit 200
 ), motivos as (
 select l.*,a.polo,a.distancia_km,case
 when not coalesce(l.ativo,false) then 'CADASTRO_INATIVO'
 when l.tipo_pessoa is distinct from 'JURIDICA' or coalesce(l.documento,'') !~ '^[0-9]{14}$' then 'NAO_PESSOA_JURIDICA'
 when exists(select 1 from public.fc_prospeccao_exclusoes e where e.empresa_id=p_empresa and e.ativo and ((e.escopo='CNPJ' and e.chave=l.documento) or (e.escopo='RAIZ' and e.chave=left(l.documento,8)))) then 'EXCLUSAO_CONFIRMADA'
 when l.uf is null or l.uf not in ('GO','MT') then 'UF_NAO_AUTORIZADA_NESTA_ETAPA'
 when l.nome ~ '\m(CIPLAN|CIMENTO PLANALTO|VOTORANTIM CIMENTOS|CIMENTOS? TOCANTINS|CSN CIMENTOS|CIMENTO NACIONAL|COMPANHIA NACIONAL DE CIMENTO|CIMENTOS? CAMPEAO|CIMENTO LIZ|LIZ CIMENTOS|CERVANTES CIMENTOS|IRMAOS SOARES|REGIONAL CALDAS|HEROI DISTRIBUIDORA|ELO MATERIAIS)\M'
   or (l.nome ~ '\m(DISTRIBUIDORA|DISTRIBUIDOR|DISTRIBUICAO|ATACADISTA|ATACADO|FABRICACAO|FABRICA)\M' and l.nome ~ '\mCIMENTOS?\M') then 'INDICIO_CONCORRENTE'
 when a.polo is null then 'MUNICIPIO_A_VALIDAR'
 when not a.no_raio then 'FORA_DOS_RAIOS_PRIORITARIOS'
 else 'CLASSIFICAR_SEGMENTO' end motivo_base,
 case
 when l.nome ~ '\m(PRE MOLDADOS?|PRE FABRICADOS?|CONCRETEIRA|CONCRETO USINADO|BLOCOS DE CONCRETO|ARTEFATOS DE CONCRETO|ARTEFATOS DE CIMENTO)\M' then 'A'
 when l.nome ~ '\m(MATERIAIS (DE|PARA) CONSTRUCAO|MATERIAL (DE|PARA) CONSTRUCAO|HOME CENTER)\M' then 'B'
 when l.nome ~ '\m(CONSTRUTORA|CONSTRUCOES|INCORPORADORA|INCORPORACOES|ENGENHARIA)\M' then 'C'
 when l.nome ~ '\m(FERRAGISTA|FERRAGENS|DEPOSITO DE MATERIAIS)\M' then 'D'
 when l.nome ~ '\m(FAZENDA|AGROPECUARIA|SILOS)\M' then 'E'
 else null end prioridade_base
 from lote l
 left join public.fc_prospeccao_areas a on a.uf=l.uf::text and a.municipio=btrim(l.cidade)
 ), gravados as (
 insert into public.fc_prospeccao_triagem(empresa_id,cliente_id,classificacao,motivo,prioridade,site_informado,whatsapp_informado,email_informado,regiao_polo,distancia_km)
 select empresa_id,id,case motivo_base
 when 'CADASTRO_INATIVO' then 'INATIVO' when 'NAO_PESSOA_JURIDICA' then 'FORA_PERFIL'
 when 'EXCLUSAO_CONFIRMADA' then 'NAO_PROSPECTAR'
 when 'UF_NAO_AUTORIZADA_NESTA_ETAPA' then 'FORA_REGIAO' when 'FORA_DOS_RAIOS_PRIORITARIOS' then 'FORA_REGIAO' when 'MUNICIPIO_A_VALIDAR' then 'REVISAO_SEGMENTO' when 'INDICIO_CONCORRENTE' then 'REVISAO_CONCORRENTE'
 else case when prioridade_base is not null then 'POTENCIAL_A_VALIDAR' else 'REVISAO_SEGMENTO' end end,
 case when motivo_base='CLASSIFICAR_SEGMENTO' then case when prioridade_base is null then 'ATIVIDADE_NAO_CONFIRMADA' else 'SEGMENTO_INFERIDO_NOME' end else motivo_base end,
 case when motivo_base='CLASSIFICAR_SEGMENTO' then prioridade_base else null end,site,whatsapp,email,polo,distancia_km from motivos
 on conflict(empresa_id,cliente_id) do nothing
 returning cliente_id
 ) select count(*)::integer,max(cliente_id::text)::uuid into v_quantidade,v_ultimo from gravados;
 update public.fc_prospeccao_progresso set ultimo_id=case when v_progresso.varredura_terminada then ultimo_id else coalesce(v_ultimo,ultimo_id) end,revisados=revisados+v_quantidade,varredura_terminada=(v_progresso.varredura_terminada or v_quantidade<200),atualizado_em=now() where empresa_id=p_empresa returning * into v_progresso;
 return jsonb_build_object('lote',v_quantidade,'revisados',v_progresso.revisados,'varredura_terminada',v_progresso.varredura_terminada,'conciliacao_necessaria',true);
end $function$;
revoke all on function public.fc_prospeccao_processar_lote(uuid) from public,anon,authenticated;
grant execute on function public.fc_prospeccao_processar_lote(uuid) to authenticated;

create function public.fc_prospeccao_indicadores(p_empresa uuid)
returns jsonb
language sql stable security invoker set search_path = ''
as $$
 with permitida as (
  select p_empresa as empresa_id
  where p_empresa=public.fc_current_empresa_id()
    and (select public.fc_eh_admin())
    and (select public.fc_usuario_ativo())
    and (select private.access_app_allowed('vendas'))
 ), contagens as (
  select count(*) as total, count(t.cliente_id) as revisados,
   count(*) filter(where t.classificacao='POTENCIAL_A_VALIDAR') as potenciais,
   count(*) filter(where t.classificacao='REVISAO_CONCORRENTE') as concorrentes_a_validar,
   count(*) filter(where t.classificacao='REVISAO_SEGMENTO') as segmentos_a_validar,
   count(*) filter(where t.classificacao='NAO_PROSPECTAR' and t.motivo='EXCLUSAO_CONFIRMADA') as excluidos
  from permitida p
  join public.fc_clientes c using(empresa_id)
  left join public.fc_prospeccao_triagem t on t.empresa_id=c.empresa_id and t.cliente_id=c.id
 )
 select to_jsonb(c) || jsonb_build_object('pendentes',c.total-c.revisados)
 from contagens c where exists (select 1 from permitida);
$$;
revoke all on function public.fc_prospeccao_indicadores(uuid) from public, anon, authenticated;
grant execute on function public.fc_prospeccao_indicadores(uuid) to authenticated;

create function private.fc_prospeccao_rotina()
returns void
language plpgsql security invoker set search_path = ''
as $$
declare
 empresa record;
 resultado jsonb;
 inicio timestamptz := clock_timestamp();
begin
 for empresa in select p.empresa_id from public.fc_prospeccao_progresso p order by p.atualizado_em loop
  if not pg_try_advisory_xact_lock(hashtextextended('forte-prospeccao:'||empresa.empresa_id::text,0)) then
   continue;
  end if;
  for lote in 1..100 loop
   resultado := public.fc_prospeccao_processar_lote(empresa.empresa_id);
   exit when (resultado->>'lote')::int < 200 or clock_timestamp()-inicio >= interval '2 seconds';
  end loop;
  exit when clock_timestamp()-inicio >= interval '2 seconds';
 end loop;
end $$;
revoke all on function private.fc_prospeccao_rotina() from public, anon, authenticated;

-- A tarefa executa somente triagem. A campanha permanece em rascunho.
select cron.schedule('forte-prospeccao-triagem', '*/2 * * * *', 'select private.fc_prospeccao_rotina()');

create function private.fc_prospeccao_marcar_exclusao()
returns trigger
language plpgsql security invoker set search_path = ''
as $$
begin
 if new.ativo then
  update public.fc_prospeccao_triagem t
  set classificacao='NAO_PROSPECTAR', motivo='EXCLUSAO_CONFIRMADA', prioridade=null, revisado_em=now()
  from public.fc_clientes c
  where c.empresa_id=new.empresa_id and t.empresa_id=c.empresa_id and t.cliente_id=c.id
    and ((new.escopo='CNPJ' and new.chave=c.documento) or (new.escopo='RAIZ' and c.documento like new.chave||'%'))
    and t.motivo is distinct from 'EXCLUSAO_CONFIRMADA';
 end if;
 return new;
end $$;
revoke all on function private.fc_prospeccao_marcar_exclusao() from public, anon, authenticated;
create trigger fc_prospeccao_marcar_exclusao
 after insert or update of ativo, chave, escopo on public.fc_prospeccao_exclusoes
 for each row execute function private.fc_prospeccao_marcar_exclusao();
